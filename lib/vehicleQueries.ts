import { client } from "@/sanityClient";

const cache = new Map();
const CACHE_DURATION = 10 * 60 * 1000; // 10 minutes

const getCached = (key: string) => {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) return cached.data;
  return undefined;
};

const priceFilterFor = (price?: string | null) =>
  price === "999" || price === "499" ? `&& price == ${price}` : "";

// Listing pages (disabled products are always hidden unless includeDisabled = true)
export const getAllShoes = async (
  price?: string | null,
  limit: number = 24,
  offset: number = 0,
  includeDisabled: boolean = false
): Promise<any[] | undefined> => {
  const cacheKey = `shoes-${price}-${limit}-${offset}-${includeDisabled}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const disabledFilter = includeDisabled ? "" : `&& isDisabled != true`;

  const query = `*[_type == "shoe" ${priceFilterFor(price)} ${disabledFilter}] | order(orderNumber asc) [${offset}...${offset + limit}] {
    _id,
    productName,
    sizes,
    disabledSizes,
    price,
    isOffer,
    offerPrice,
    buyOneGetOne,
    isDisabled,
    disableReason,
    stock,
    productLabel,
    "imageUrl": images[0].asset->url + "?w=400&h=400&auto=format&q=85&fit=crop"
  }`;

  try {
    const shoes = await client.fetch(query);
    cache.set(cacheKey, { data: shoes, timestamp: Date.now() });
    return shoes;
  } catch (error) {
    console.error("Error fetching shoes:", error);
    return undefined;
  }
};

// TESTING: how many products are disabled (respects the price filter)
export const getDisabledCount = async (price?: string | null): Promise<number> => {
  const cacheKey = `disabled-count-${price}`;
  const cached = getCached(cacheKey);
  if (cached !== undefined) return cached;

  const query = `count(*[_type == "shoe" ${priceFilterFor(price)} && isDisabled == true])`;

  try {
    const count: number = await client.fetch(query);
    cache.set(cacheKey, { data: count, timestamp: Date.now() });
    return count;
  } catch (error) {
    console.error("Error fetching disabled count:", error);
    return 0;
  }
};

export async function getReviewImages(): Promise<string[]> {
  const query = `*[_type == "review" && isApproved == true && count(reviewImages) > 0].reviewImages[].asset->url`;
  return client.fetch(query);
}

// Detail pages
export const getShoeById = async (id: string): Promise<any | undefined> => {
  const cacheKey = `shoe-${id}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const query = `*[_type == "shoe" && _id == $id][0] {
    _id,
    productName,
    shoeBrand,
    category,
    sizes,
    disabledSizes,
    colorVariants,
    description,
    madeIn,
    price,
    isOffer,
    offerPrice,
    buyOneGetOne,
    "images": images[0...4] {
      "url": asset->url + "?w=800&h=800&auto=format&q=90&fit=fillmax",
      "thumbnail": asset->url + "?w=200&h=200&auto=format&q=80&fit=crop"
    }
  }`;

  try {
    const shoe = await client.fetch(query, { id });
    if (shoe) cache.set(cacheKey, { data: shoe, timestamp: Date.now() });
    return shoe || undefined;
  } catch (error) {
    console.error("Error fetching shoe:", error);
    return undefined;
  }
};