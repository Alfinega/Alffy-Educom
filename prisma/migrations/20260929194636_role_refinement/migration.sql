-- AlterTable
ALTER TABLE "user" ADD COLUMN     "operatorFunctions" TEXT[] DEFAULT ARRAY[]::TEXT[];
