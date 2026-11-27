import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Sample products so you can test checkout. Replace with your real catalogue.
const products = [
  { id: 'sample-jollof', name: 'Sample: Jollof Rice & Chicken', priceKobo: 350000 },
  { id: 'sample-afang', name: 'Sample: Afang Soup & Fufu', priceKobo: 400000 },
  { id: 'sample-zobo', name: 'Sample: Zobo Drink', priceKobo: 50000 },
];

for (const product of products) {
  await prisma.product.upsert({ where: { id: product.id }, update: {}, create: product });
}
console.log(`Seeded ${products.length} sample products`);
await prisma.$disconnect();
