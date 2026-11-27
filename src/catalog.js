// Keep the storefront catalogue here. Prices are in kobo (NGN 1 = 100 kobo).
// Orders snapshot these values, but products are never read from or written to the database.
export const products = Object.freeze([
  Object.freeze({
    id: 'sample-jollof',
    name: 'Sample: Jollof Rice & Chicken',
    priceKobo: 350000,
    imageUrl:
      'https://images.unsplash.com/photo-1664992960082-0ea299a9c53e?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-afang',
    name: 'Sample: Afang Soup & Fufu',
    priceKobo: 400000,
    imageUrl:
      'https://images.unsplash.com/photo-1665332561290-cc6757172890?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-zobo',
    name: 'Sample: Zobo Drink',
    priceKobo: 50000,
    imageUrl:
      'https://images.unsplash.com/photo-1622990628493-249cca6603e9?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
]);

const productsById = new Map(products.map((product) => [product.id, product]));

export function productsForIds(ids) {
  return ids.map((id) => productsById.get(id)).filter((product) => product?.available);
}
