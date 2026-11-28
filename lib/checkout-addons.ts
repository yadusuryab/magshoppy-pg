// lib/checkout-addons.ts
// Server-side resolution of the "Custom Add-ons" configured in Sanity settings.
// The client only sends add-on keys; titles and prices always come from Sanity.

export interface ResolvedAddon {
  _key: string;
  title: string;
  price: number;
}

export async function resolveCustomAddons(
  client: { fetch: (q: string, p?: any) => Promise<any> },
  keys: unknown,
): Promise<{ items: ResolvedAddon[]; total: number; missing: boolean }> {
  const wanted = Array.isArray(keys)
    ? [...new Set(keys.filter((k): k is string => typeof k === "string"))].slice(0, 20)
    : [];
  if (wanted.length === 0) return { items: [], total: 0, missing: false };

  const settings = await client.fetch(
    `*[_type == "settings"][0]{ customAddons[]{ _key, title, price, isActive } }`,
  );
  const available: any[] = settings?.customAddons ?? [];

  const items: ResolvedAddon[] = available
    .filter((a) => a?.isActive !== false && wanted.includes(a._key))
    .map((a) => ({
      _key: a._key,
      title: String(a.title ?? "Add-on"),
      price: Math.max(0, Number(a.price) || 0),
    }));

  return {
    items,
    total: items.reduce((sum, a) => sum + a.price, 0),
    // an add-on was disabled/removed after the customer added it
    missing: items.length !== wanted.length,
  };
}