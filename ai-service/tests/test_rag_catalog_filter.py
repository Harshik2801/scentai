"""Structured product filtering, checked against a snapshot of the real catalog (25 perfumes)
and the product questions of the chatbot evaluation (D:\\mohit\\evaluation\\questions.py)."""
import pytest

from rag.catalog_filter import filter_products, parse
from rag.chunking import chunk_product
from rag.generation import plain_text
from rag.models import Hit

# slug, name, brand, category, gender, size ml, price, notes
CATALOG = [
    ('amber-nights', 'Amber Nights', 'N\xe9roli', 'Oriental', 'women', 50, 135.0, 'Amber|Vanilla|Incense|Rose'),
    ('bergamot-sun', 'Bergamot Sun', 'Aurora Scents', 'Citrus', 'unisex', 100, 95.0, 'Bergamot|Neroli|Cedar|Musk'),
    ('cedar-smoke', 'Cedar & Smoke', 'Atelier Noir', 'Woody', 'men', 75, 137.0, 'Cedar|Birch tar|Amber|Black pepper'),
    ('cotton-linen', 'Cotton Linen', 'Fleur & Co.', 'Fresh', 'unisex', 75, 85.0, 'Linen|Iris|White musk|Aldehydes'),
    ('grapefruit-zest', 'Grapefruit Zest', 'Botanique', 'Citrus', 'unisex', 100, 89.0, 'Pink grapefruit|Rosemary|Vetiver|Mint'),
    ('green-tea-retreat', 'Green Tea Retreat', 'N\xe9roli', 'Fresh', 'unisex', 75, 114.0, 'Green tea|Mint|Bergamot|Cedar'),
    ('jasmine-veil', 'Jasmine Veil', 'N\xe9roli', 'Floral', 'women', 75, 145.0, 'Jasmine|Sandalwood|Green tea|Amber'),
    ('lemon-grove', 'Lemon Grove', 'Fleur & Co.', 'Citrus', 'women', 75, 91.0, 'Lemon|Verbena|Jasmine|Musk'),
    ('lily-garden', 'Lily Garden', 'Fleur & Co.', 'Floral', 'women', 50, 79.0, 'Lily of the valley|Muguet|Heliotrope|White musk'),
    ('mandarin-splash', 'Mandarin Splash', 'Atelier Noir', 'Citrus', 'men', 75, 132.0, 'Mandarin|Cardamom|Amber|Sandalwood'),
    ('milano-by-prada-unisex-citrus-elegance', 'Milano by Prada: Unisex Citrus Elegance', 'Prada', 'Citrus', 'unisex', 50, 80.0, 'Bergamot|Orange Blossom|Neroli|Cedarwood|Amber|Patchouli'),
    ('morning-dew', 'Morning Dew', 'Botanique', 'Fresh', 'women', 50, 79.0, 'Green leaves|Cucumber|Lily|Musk'),
    ('oudh-royale', 'Oudh Royale', 'N\xe9roli', 'Woody', 'men', 50, 210.0, 'Oud|Rose|Saffron|Amber'),
    ('patchouli-velvet', 'Patchouli Velvet', 'Botanique', 'Oriental', 'unisex', 75, 109.0, 'Patchouli|Cocoa|Sandalwood|Vanilla'),
    ('peony-bloom', 'Peony Bloom', 'Aurora Scents', 'Floral', 'women', 50, 89.0, 'Peony|Lychee|Pink pepper|Raspberry'),
    ('pine-ember', 'Pine Ember', 'Aurora Scents', 'Woody', 'men', 75, 105.0, 'Pine|Amber|Clove|Balsam'),
    ('rainforest', 'Rainforest', 'Maison Lumi\xe8re', 'Fresh', 'unisex', 100, 115.0, 'Petrichor|Fern|Galbanum|Vetiver'),
    ('rose-eternelle', 'Rose \xc9ternelle', 'Maison Lumi\xe8re', 'Floral', 'women', 50, 129.0, 'Damask rose|Peony|White musk|Iris'),
    ('saffron-dream', 'Saffron Dream', 'Aurora Scents', 'Oriental', 'women', 50, 179.0, 'Saffron|Rose|Oud|Honey'),
    ('sandalwood-reserve', 'Sandalwood Reserve', 'Maison Lumi\xe8re', 'Woody', 'men', 100, 165.0, 'Sandalwood|Cedar|Leather|Vetiver'),
    ('sea-salt-air', 'Sea Salt Air', 'Aurora Scents', 'Fresh', 'unisex', 100, 89.0, 'Sea salt|Marine accord|Driftwood|Bergamot'),
    ('spice-bazaar', 'Spice Bazaar', 'Atelier Noir', 'Oriental', 'unisex', 75, 119.0, 'Cardamom|Cinnamon|Clove|Amber'),
    ('vanilla-smoke', 'Vanilla Smoke', 'Maison Lumi\xe8re', 'Oriental', 'unisex', 50, 125.0, 'Vanilla|Smoke|Tonka bean|Benzoin'),
    ('vetiver-roots', 'Vetiver Roots', 'Botanique', 'Woody', 'unisex', 100, 99.0, 'Vetiver|Grapefruit|Tobacco|Iris'),
    ('wildflower-trail', 'Wildflower Trail', 'Botanique', 'Floral', 'unisex', 50, 95.0, 'Violet|Daisy|Green accord|Vetiver'),
]


def as_hits():
    hits = []
    for slug, name, brand, cat, gender, size, price, notes in CATALOG:
        chunk = chunk_product({
            "slug": slug, "name": name, "brand": brand, "category": {"name": cat},
            "gender": gender, "sizeMl": size, "priceCents": int(price * 100), "stock": 5,
            "notes": notes.split("|"), "description": "",
        })
        hits.append(Hit(id=chunk.id, text=chunk.text, metadata=chunk.metadata,
                        collection="products", score=1.0))
    return hits


PRODUCTS = as_hits()


def names(question):
    c = parse(question, PRODUCTS)
    return [p.metadata["name"].split(":")[0] for p in filter_products(c, PRODUCTS)] if c.filters else None


@pytest.mark.parametrize("question,expected", [
    ("Do you have a fresh perfume for summer?",
     ["Cotton Linen", "Green Tea Retreat", "Morning Dew", "Rainforest", "Sea Salt Air"]),
    ("Which woody perfumes do you sell?",
     ["Cedar & Smoke", "Oudh Royale", "Pine Ember", "Sandalwood Reserve", "Vetiver Roots"]),
    ("Do you have any perfumes under $85?", ["Lily Garden", "Milano by Prada", "Morning Dew"]),
    ("Can you recommend a floral perfume for women?",
     ["Jasmine Veil", "Lily Garden", "Peony Bloom", "Rose \u00c9ternelle"]),
    ("Which perfumes contain amber?",
     ["Amber Nights", "Cedar & Smoke", "Jasmine Veil", "Mandarin Splash", "Milano by Prada",
      "Oudh Royale", "Pine Ember", "Spice Bazaar"]),
    ("Do you have a perfume with oud?", ["Oudh Royale", "Saffron Dream"]),
    ("Which citrus perfumes do you have?",
     ["Bergamot Sun", "Grapefruit Zest", "Lemon Grove", "Mandarin Splash", "Milano by Prada"]),
    ("I like vanilla. What would you suggest?", ["Amber Nights", "Patchouli Velvet", "Vanilla Smoke"]),
    ("Do you have a unisex woody perfume?", ["Vetiver Roots"]),
    ("Which perfumes are made by Atelier Noir?", ["Cedar & Smoke", "Mandarin Splash", "Spice Bazaar"]),
    ("What is a good perfume for men under $110?", ["Pine Ember"]),
    ("Which perfumes have rose notes?", ["Amber Nights", "Oudh Royale", "Rose \u00c9ternelle", "Saffron Dream"]),
    ("Do you sell a perfume with green tea?", ["Green Tea Retreat", "Jasmine Veil"]),
    ("Which Botanique perfumes do you have?",
     ["Grapefruit Zest", "Morning Dew", "Patchouli Velvet", "Vetiver Roots", "Wildflower Trail"]),
    ("Do you have a perfume with mint?", ["Grapefruit Zest", "Green Tea Retreat"]),
    ("Which perfumes come in a 100 ml bottle?",
     ["Bergamot Sun", "Grapefruit Zest", "Rainforest", "Sandalwood Reserve", "Sea Salt Air", "Vetiver Roots"]),
])
def test_eval_list_questions_get_the_complete_list(question, expected):
    assert names(question) == expected


def test_spicy_finds_spice_bazaar_and_other_spiced_perfumes():
    found = names("Do you have a spicy perfume?")
    assert "Spice Bazaar" in found and "Pine Ember" in found and "Mandarin Splash" in found
    assert "Lily Garden" not in found


def test_most_expensive_puts_the_priciest_first():
    assert names("What is your most expensive perfume?")[0] == "Oudh Royale"
    assert names("What is your cheapest perfume?")[0] in ("Lily Garden", "Morning Dew")


@pytest.mark.parametrize("question", [
    "How much does Oudh Royale cost?",
    "What are the scent notes of Vanilla Smoke?",  # "vanilla" is part of the name, not a filter
    "Which brand makes Rose Eternelle?",            # accents do not matter
    "What does Sea Salt Air smell like?",
    "Is Saffron Dream for men or for women?",       # both genders: a question, not a filter
    "What notes are in Milano by Prada?",           # short form of "Milano by Prada: ..."
])
def test_named_products_are_found_and_not_turned_into_filters(question):
    c = parse(question, PRODUCTS)
    assert len(c.named) == 1 and not c.filters


def test_two_named_products():
    c = parse("What is the difference between Lily Garden and Peony Bloom?", PRODUCTS)
    assert sorted(c.named) == ["product:lily-garden", "product:peony-bloom"]


@pytest.mark.parametrize("question", [
    "How long does shipping take?", "Can I return an opened bottle?", "Do you ship to Canada?",
    "Who won the 2018 FIFA World Cup?", "What is the weather in Paris today?",
    "Can you write a Python function that sorts a list?", "Is there a loyalty points program?",
    "Do you offer discounts?", "Do I need an account to place an order?",
])
def test_non_product_questions_get_no_filter(question):
    assert not parse(question, PRODUCTS).filters


def test_no_match_is_an_empty_list_with_a_readable_description():
    c = parse("Do you have a woody perfume under $50?", PRODUCTS)
    assert c.filters and filter_products(c, PRODUCTS) == []
    assert c.describe() == "woody, under $50"


def test_price_bounds():
    assert names("perfumes between $80 and $85") == ["Cotton Linen", "Milano by Prada"]
    assert names("unisex perfumes over $115") == ["Spice Bazaar", "Vanilla Smoke"]
    assert names("men's perfume up to $105") == ["Pine Ember"]


def test_results_are_capped():
    assert len(names("which perfumes do you have for everyone, cheapest first?")) == 10


def test_plain_text_strips_markdown():
    assert plain_text("**Oud** is [here](page /login).\n## Title") == "Oud is here.\nTitle"