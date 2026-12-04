import { listOptions } from "@/lib/admin/options";
import { OptionListManager } from "@/components/admin/option-list-manager";

export const metadata = { title: "Dropdown lists" };

export default async function AdminListsPage() {
  const [categories, genders, tags] = await Promise.all([
    listOptions("category"),
    listOptions("gender"),
    listOptions("tag"),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Dropdown lists</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The options offered in the admin dropdowns. You can also add an option directly from a
          dropdown with its + button. Options in use cannot be deleted. Order statuses are fixed,
          because each step has its own rules (for example, cancelling restocks).
        </p>
      </div>
      <OptionListManager
        list="category"
        title="Categories"
        description="Fragrance families. Each one gets its own page in the store. New ones use the neutral colour theme."
        usedBy="perfume(s)"
        options={categories}
      />
      <OptionListManager
        list="gender"
        title="Genders"
        description="Who a perfume is made for, shown on product pages."
        usedBy="perfume(s)"
        options={genders}
      />
      <OptionListManager
        list="tag"
        title="Carousel tags"
        description="The label on a featured perfume in the home page carousel."
        usedBy="featured perfume(s)"
        options={tags}
      />
    </div>
  );
}
