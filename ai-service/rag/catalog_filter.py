"""Structured product filtering: the part of a question that vector search cannot do.

Similarity search finds text that *sounds like* the question, but it cannot apply conditions
such as "under $85", "100 ml", "made by Botanique", "with mint" or "most expensive", and the
reranker keeps only 3 chunks, which cuts lists short. The catalog is small (tens of products),
so we read every product chunk's metadata and filter it exactly, in code.

The vocabulary (brands, categories, notes, product names) is taken from the indexed data
itself, so new products and brands work without code changes.
"""
import re
import unicodedata
from dataclasses import dataclass, field, replace

from rag.models import Hit

MAX_MATCHES = 10

# Words that are part of note names but say nothing on their own ("white musk", "green accord").
GENERIC_NOTE_WORDS = frozenset(
    "accord white black pink of the valley leaves bean tar blossom green".split()
)
# Customer words that stand for a group of notes.
NOTE_SYNONYMS = {
    "spicy": {"cardamom", "cinnamon", "clove", "pepper", "saffron"},
    "spice": {"cardamom", "cinnamon", "clove", "pepper", "saffron"},
    "smoky": {"smoke", "birch", "incense", "tobacco"},
    "sweet": {"vanilla", "honey", "tonka", "cocoa"},
    "fruity": {"lychee", "raspberry", "grapefruit", "mandarin", "lemon"},
    "minty": {"mint"},
}
GENDER_WORDS = {
    "men": {"men", "man", "male", "him", "his", "masculine", "gentleman", "boyfriend", "husband"},
    "women": {"women", "woman", "female", "her", "feminine", "lady", "ladies", "girlfriend", "wife"},
    "unisex": {"unisex", "everyone", "gender neutral", "genderless"},
}
SORT_DESC = re.compile(r"\b(most expensive|priciest|highest[- ]priced?|dearest|most costly)\b")
SORT_ASC = re.compile(r"\b(cheapest|least expensive|lowest[- ]priced?|most affordable|lowest price)\b")
PRICE_MAX = re.compile(
    r"\b(under|below|less than|cheaper than|up to|at most|no more than|max(?:imum)?|within)\s*"
    r"\$?\s*(\d+(?:\.\d+)?)"
)
PRICE_MIN = re.compile(r"\b(over|above|more than|at least|from)\s*\$?\s*(\d+(?:\.\d+)?)")
PRICE_BETWEEN = re.compile(r"\bbetween\s*\$?\s*(\d+(?:\.\d+)?)\s*(?:and|-|to)\s*\$?\s*(\d+(?:\.\d+)?)")
SIZE = re.compile(r"\b(\d{2,4})\s*(?:ml|millilit(?:er|re)s?)\b")


def normalize(text: str) -> str:
    """Lower case, accents removed ("Neroli" == "Néroli"), punctuation turned into spaces."""
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return " " + " ".join(re.findall(r"\$?\d+(?:\.\d+)?|[a-z0-9]+", text)) + " "


def _has(phrase: str, text: str) -> bool:
    return f" {phrase.strip()} " in text


@dataclass
class Constraints:
    gender: str = ""
    categories: set[str] = field(default_factory=set)
    # Each term must match: brand words and/or note words (some words are both, e.g. neroli).
    terms: list[set[str]] = field(default_factory=list)
    term_labels: list[str] = field(default_factory=list)
    max_price: float | None = None
    max_inclusive: bool = False
    min_price: float | None = None
    min_inclusive: bool = False
    size_ml: int | None = None
    sort: str = ""  # "desc" | "asc"
    named: list[str] = field(default_factory=list)  # ids of products named in the question

    @property
    def filters(self) -> bool:
        return bool(
            self.gender or self.categories or self.terms or self.max_price is not None
            or self.min_price is not None or self.size_ml or self.sort
        )

    def describe(self) -> str:
        parts = []
        if self.categories:
            parts.append("/".join(sorted(self.categories)))
        if self.gender:
            parts.append(f"for {self.gender}")
        parts += self.term_labels
        if self.max_price is not None:
            parts.append(f"{'up to' if self.max_inclusive else 'under'} ${self.max_price:g}")
        if self.min_price is not None:
            parts.append(f"over ${self.min_price:g}")
        if self.size_ml:
            parts.append(f"{self.size_ml} ml")
        if self.sort:
            parts.append("most expensive first" if self.sort == "desc" else "cheapest first")
        return ", ".join(parts)


def _names(meta: dict) -> list[str]:
    """Ways a customer may write a product name: full name and the part before a colon."""
    name = normalize(str(meta.get("name", ""))).strip()
    short = normalize(str(meta.get("name", "")).split(":")[0]).strip()
    return sorted({name, short}, key=len, reverse=True)


def _note_words(meta: dict) -> tuple[set[str], set[str]]:
    """(full note phrases, single meaningful note words) of one product."""
    phrases = {normalize(n).strip() for n in str(meta.get("notes", "")).split("|") if n.strip()}
    words = {w for p in phrases for w in p.split() if w not in GENERIC_NOTE_WORDS and len(w) > 2}
    return phrases, words


def parse(query: str, products: list[Hit]) -> Constraints:
    q = normalize(query)
    c = Constraints()

    # 1. Product names first, then remove them so "Vanilla Smoke" is not read as a note filter.
    for p in sorted(products, key=lambda h: -len(_names(h.metadata)[0])):
        for name in _names(p.metadata):
            if name and _has(name, q):
                c.named.append(p.id)
                q = q.replace(f" {name} ", " ")
                break

    # 2. Price, size and sorting.
    if m := PRICE_BETWEEN.search(q):
        c.min_price, c.max_price = float(m.group(1)), float(m.group(2))
        c.min_inclusive = c.max_inclusive = True
    else:
        if m := PRICE_MAX.search(q):
            c.max_price = float(m.group(2))
            c.max_inclusive = m.group(1) in ("up to", "at most", "no more than", "max", "maximum", "within")
        if m := PRICE_MIN.search(q):
            if m.group(1) != "from" or "$" in m.group(0):
                c.min_price = float(m.group(2))
                c.min_inclusive = m.group(1) in ("at least", "from")
    if m := SIZE.search(q):
        c.size_ml = int(m.group(1))
    if SORT_DESC.search(q):
        c.sort = "desc"
    elif SORT_ASC.search(q):
        c.sort = "asc"

    # 3. Gender. "for men or for women?" names both, which is a question, not a filter.
    found = {g for g, words in GENDER_WORDS.items() if any(_has(w, q) for w in words)}
    if len(found) == 1:
        c.gender = found.pop()

    # 4. Categories, brands and notes, using the words that occur in the catalog.
    categories = {normalize(str(p.metadata.get("category", ""))).strip() for p in products} - {""}
    for cat in categories:
        stem = cat.rstrip("y")  # "woody" also matches "wood"
        if _has(cat, q) or (len(stem) > 3 and _has(stem, q)):
            c.categories.add(cat)
    brands = {normalize(str(p.metadata.get("brand", ""))).strip() for p in products} - {""}
    phrases: set[str] = set()
    words: set[str] = set()
    for p in products:
        ph, wd = _note_words(p.metadata)
        phrases |= ph
        words |= wd
    words -= categories
    used: set[str] = set()
    for phrase in sorted(phrases | brands, key=len, reverse=True):  # "green tea" before "tea"
        if " " in phrase and _has(phrase, q) and not (set(phrase.split()) <= used):
            c.terms.append({phrase})
            c.term_labels.append(f"with {phrase}" if phrase in phrases else f"by {phrase}")
            used |= set(phrase.split())
    for word in sorted((words | brands) - used):
        if " " not in word and _has(word, q):
            c.terms.append({word})
            c.term_labels.append(f"with {word}" if word in words else f"by {word}")
            used.add(word)
    for word, group in NOTE_SYNONYMS.items():
        if _has(word, q) and not any(t & group for t in c.terms):
            c.terms.append(set(group))
            c.term_labels.append(word)
    return c


def _matches(p: Hit, c: Constraints) -> bool:
    m = p.metadata
    price = float(m.get("price", 0))
    if c.gender and str(m.get("gender", "")).lower() != c.gender:
        return False
    if c.categories and normalize(str(m.get("category", ""))).strip() not in c.categories:
        return False
    if c.max_price is not None and (price > c.max_price or (price == c.max_price and not c.max_inclusive)):
        return False
    if c.min_price is not None and (price < c.min_price or (price == c.min_price and not c.min_inclusive)):
        return False
    if c.size_ml and int(m.get("size_ml", 0)) != c.size_ml:
        return False
    phrases, words = _note_words(m)
    brand = normalize(str(m.get("brand", ""))).strip()
    for term in c.terms:
        if not any(t == brand or t in phrases or t in words for t in term):
            return False
    return True


def filter_products(c: Constraints, products: list[Hit]) -> list[Hit]:
    """Products that meet every condition, best first. Empty when nothing matches."""
    found = [p for p in products if _matches(p, c)]
    if c.sort:
        found.sort(key=lambda p: float(p.metadata.get("price", 0)), reverse=c.sort == "desc")
    else:
        found.sort(key=lambda p: str(p.metadata.get("name", "")))
    return [replace(p, score=1.0, final_score=1.0) for p in found[:MAX_MATCHES]]
