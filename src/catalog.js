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
  Object.freeze({
    id: 'sample-fried-rice',
    name: 'Sample: Nigerian Fried Rice & Chicken',
    priceKobo: 350000,
    imageUrl:
      'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-egusi',
    name: 'Sample: Egusi Soup & Pounded Yam',
    priceKobo: 420000,
    imageUrl:
      'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-ogbono',
    name: 'Sample: Ogbono Soup & Eba',
    priceKobo: 380000,
    imageUrl:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-okra',
    name: 'Sample: Okra Soup & Eba',
    priceKobo: 350000,
    imageUrl:
      'https://images.unsplash.com/photo-1665332561290-cc6757172890?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-efo-riro',
    name: 'Sample: Efo Riro & Amala',
    priceKobo: 380000,
    imageUrl:
      'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-oha-soup',
    name: 'Sample: Oha Soup & Fufu',
    priceKobo: 420000,
    imageUrl:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-goat-pepper-soup',
    name: 'Sample: Goat Meat Pepper Soup',
    priceKobo: 300000,
    imageUrl:
      'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-grilled-chicken',
    name: 'Sample: Grilled Chicken',
    priceKobo: 250000,
    imageUrl:
      'https://images.unsplash.com/photo-1532550907401-a500c9a57435?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-beef-suya',
    name: 'Sample: Beef Suya',
    priceKobo: 250000,
    imageUrl:
      'https://images.unsplash.com/photo-1529042410759-befb1204b468?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-grilled-tilapia',
    name: 'Sample: Grilled Tilapia',
    priceKobo: 600000,
    imageUrl:
      'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-yam-porridge',
    name: 'Sample: Yam Porridge',
    priceKobo: 250000,
    imageUrl:
      'https://images.unsplash.com/photo-1476224203421-9ac39bcb3327?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-beans-plantain',
    name: 'Sample: Beans & Fried Plantain',
    priceKobo: 220000,
    imageUrl:
      'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-moi-moi',
    name: 'Sample: Moi Moi',
    priceKobo: 90000,
    imageUrl:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-puff-puff',
    name: 'Sample: Puff Puff (6 pieces)',
    priceKobo: 80000,
    imageUrl:
      'https://images.unsplash.com/photo-1608198093002-ad4e005484df?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-meat-pie',
    name: 'Sample: Meat Pie',
    priceKobo: 80000,
    imageUrl:
      'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-chin-chin',
    name: 'Sample: Chin Chin',
    priceKobo: 50000,
    imageUrl:
      'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
  Object.freeze({
    id: 'sample-chapman',
    name: 'Sample: Chapman',
    priceKobo: 80000,
    imageUrl:
      'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=80',
    available: true,
  }),
]);

const productsById = new Map(products.map((product) => [product.id, product]));

export function productsForIds(ids) {
  return ids.map((id) => productsById.get(id)).filter((product) => product?.available);
}
