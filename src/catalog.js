// Keep the storefront catalogue here. Prices are in kobo (NGN 1 = 100 kobo).
// Orders snapshot these values, but products are never read from or written to the database.
export const products = Object.freeze([
  Object.freeze({
    id: 'sample-jollof',
    name: 'Nigerian Jollof Rice & Chicken',
    priceKobo: 350000,
    imageUrl:
      'https://images.squarespace-cdn.com/content/v1/60087da137ab9c7d931e35aa/1611169244876-9GMI5H3YDB23PBRMVMN8/JOLLOF%2BRICE.JPG?format=1000w',
    available: true,
  }),
  Object.freeze({
    id: 'sample-afang',
    name: 'Afang Soup with Fufu',
    priceKobo: 400000,
    imageUrl:
      'https://bestnigerianfoodinkigali.com/cdn/shop/products/Afangsoup_1024x.jpg?v=1628784514',
    available: true,
  }),
  Object.freeze({
    id: 'sample-zobo',
    name: 'Chilled Zobo Drink',
    priceKobo: 50000,
    imageUrl:
      'https://proveg.org/ng/wp-content/uploads/sites/4/2024/04/Zobo-drink-scaled-e1696244205636-500x500.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-fried-rice',
    name: 'Nigerian Fried Rice & Chicken',
    priceKobo: 350000,
    imageUrl:
      'https://glovo.dhmedia.io/image/global-menu-service/GV_KE/vendor/847062/PRODUCT/4ba66c0a-5181-43a8-834d-a6e13e1ae3f9.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-egusi',
    name: 'Egusi Soup with Pounded Yam',
    priceKobo: 420000,
    imageUrl:
      'https://static.wixstatic.com/media/c0905d_30d5d84737134959860843b446b3a8f7~mv2.jpeg/v1/fill/w_980,h_980,al_c,q_85/c0905d_30d5d84737134959860843b446b3a8f7~mv2.jpeg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-ogbono',
    name: 'Ogbono Soup with Eba',
    priceKobo: 380000,
    imageUrl:
      'https://africanfolder.com/wp-content/uploads/2024/10/Ogbono-Soup-and-Swallow.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-okra',
    name: 'Okra Soup with Eba',
    priceKobo: 350000,
    imageUrl:
      'https://clipart-library.com/2023/Attachment-1-30-1.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-efo-riro',
    name: 'Efo Riro with Amala',
    priceKobo: 380000,
    imageUrl:
      'https://snackriteca.com/cdn/shop/files/ScreenShot2025-03-17at10.49.53AM.png?v=1742223374',
    available: true,
  }),
  Object.freeze({
    id: 'sample-oha-soup',
    name: 'Oha Soup with Fufu',
    priceKobo: 420000,
    imageUrl:
      'https://img-global.cpcdn.com/recipes/1c9168e245b17a8c/1200x630cq80/photo.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-goat-pepper-soup',
    name: 'Nigerian Goat Meat Pepper Soup',
    priceKobo: 300000,
    imageUrl:
      'https://cheflolaskitchen.com/wp-content/uploads/2018/05/nigerian-goat-meat-pepper-soup-3-500x450.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-grilled-chicken',
    name: 'Suya-Spiced Grilled Chicken',
    priceKobo: 250000,
    imageUrl:
      'https://www.skipthedishes.com/_next/image?q=75&url=https%3A%2F%2Fmenu-images-static.skipthedishes.com%2Fimages%2Fresized%2Fitem-b11d5ef57ec87c8fa978.jpeg&w=1200',
    available: true,
  }),
  Object.freeze({
    id: 'sample-beef-suya',
    name: 'Northern Beef Suya',
    priceKobo: 250000,
    imageUrl:
      'https://www.chilipeppermadness.com/wp-content/uploads/2025/09/Suya-Recipe3.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-grilled-tilapia',
    name: 'Pepper-Grilled Tilapia',
    priceKobo: 600000,
    imageUrl:
      'https://i0.wp.com/www.afrolems.com/wp-content/uploads/2017/02/Barbecue-fish.jpg?ssl=1',
    available: true,
  }),
  Object.freeze({
    id: 'sample-yam-porridge',
    name: 'Asaro (Yam Porridge)',
    priceKobo: 250000,
    imageUrl:
      'https://www.tasteatlas.com/images/dishes/cc57c21fc36c476a8d78005274808600.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-beans-plantain',
    name: 'Ewa Agoyin with Fried Plantain',
    priceKobo: 220000,
    imageUrl:
      'https://img-global.cpcdn.com/recipes/a6f1cf8c9556ff3a/680x781cq80/ewa-agoyin-and-plantain-recipe-main-photo.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-moi-moi',
    name: 'Steamed Moi Moi',
    priceKobo: 90000,
    imageUrl:
      'https://static.wixstatic.com/media/8c17b5_69c352a7f26e458c96229e661ae7bfbc~mv2.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-puff-puff',
    name: 'Puff Puff (6 pieces)',
    priceKobo: 80000,
    imageUrl:
      'https://image.api.sportal365.com/process/smp-images-production/pulse.ng/25072024/270c7f30-02bf-4494-81bc-206661fafc8e',
    available: true,
  }),
  Object.freeze({
    id: 'sample-meat-pie',
    name: 'Nigerian Meat Pie',
    priceKobo: 80000,
    imageUrl:
      'https://www.nigerianfoodtv.com/wp-content/uploads/2023/09/Nigerian-meat-pie-Homemade-meat-pie-Meat-pie-recipe.jpg',
    available: true,
  }),
  Object.freeze({
    id: 'sample-chin-chin',
    name: 'Crunchy Chin Chin',
    priceKobo: 50000,
    imageUrl:
      'https://cdn.shopify.com/s/files/1/0521/2415/6104/articles/Chin_Chin.jpg?v=1639595235',
    available: true,
  }),
  Object.freeze({
    id: 'sample-chapman',
    name: 'Classic Chapman',
    priceKobo: 80000,
    imageUrl:
      'https://i.pinimg.com/736x/81/a4/cc/81a4cc8d14614b2e699ee3896cc59c23.jpg',
    available: true,
  }),
]);

const productsById = new Map(products.map((product) => [product.id, product]));

export function productsForIds(ids) {
  return ids.map((id) => productsById.get(id)).filter((product) => product?.available);
}
