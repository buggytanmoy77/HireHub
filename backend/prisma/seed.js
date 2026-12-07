require("dotenv/config");

const prisma = require("../src/config/db");
const { ensureSeededResources } = require("../src/services/course.service");

async function main() {
  const result = await ensureSeededResources({ force: true });
  console.log(
    `Seeded ${result.skillsCount} skills and ${result.resourcesCount} learning resources.`
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
