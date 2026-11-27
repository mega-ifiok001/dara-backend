// Keep the storefront catalogue here. Prices are in kobo (NGN 1 = 100 kobo).
// Orders snapshot these values, but products are never read from or written to the database.
export const products = Object.freeze([
  Object.freeze({
    id: 'sample-jollof',
    name: 'Sample: Jollof Rice & Chicken',
    priceKobo: 350000,
    available: true,
  }),
  Object.freeze({
    id: 'sample-afang',
    name: 'Sample: Afang Soup & Fufu',
    priceKobo: 400000,
    available: true,
  }),
  Object.freeze({
    id: 'sample-zobo',
    name: 'Sample: Zobo Drink',
    priceKobo: 50000,
    available: true,
  }),
]);

const productsById = new Map(products.map((product) => [product.id, product]));

export function productsForIds(ids) {
  return ids.map((id) => productsById.get(id)).filter((product) => product?.available);
}
