/*
  Warnings:

  - A unique constraint covering the columns `[seq_num]` on the table `orders` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[seq_num]` on the table `pos_sales` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "seq_num" SERIAL NOT NULL;

-- AlterTable
ALTER TABLE "pos_sales" ADD COLUMN     "seq_num" SERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "orders_seq_num_key" ON "orders"("seq_num");

-- CreateIndex
CREATE UNIQUE INDEX "pos_sales_seq_num_key" ON "pos_sales"("seq_num");
