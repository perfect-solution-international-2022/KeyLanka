-- DropForeignKey
ALTER TABLE `Order` DROP FOREIGN KEY `Order_userId_fkey`;

-- AlterTable
ALTER TABLE `Order` ADD COLUMN `amountTendered` DECIMAL(10, 2) NULL,
    ADD COLUMN `cashierId` INTEGER NULL,
    ADD COLUMN `changeAmount` DECIMAL(10, 2) NULL,
    ADD COLUMN `channel` VARCHAR(191) NOT NULL DEFAULT 'online',
    ADD COLUMN `discount` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `notes` TEXT NULL,
    MODIFY `userId` INTEGER NULL;

-- AlterTable
ALTER TABLE `Product` ADD COLUMN `isService` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `showOnPos` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `showOnWeb` BOOLEAN NOT NULL DEFAULT true;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
