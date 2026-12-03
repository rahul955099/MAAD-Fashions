import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { createThrottlerStorage } from './security/throttler-storage';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { AdminModule } from './admin/admin.module';
import { OrdersController } from './orders/orders.controller';
import { OrdersService } from './orders/orders.service';
import { CustomOrdersModule } from './custom-orders/custom-orders.module';
import { ProductsModule } from './products/products.module';
import { TryOnModule } from './tryon/tryon.module';
import { CustomersModule } from './customers/customers.module';
import { StallsModule } from './stalls/stalls.module';
import { CarouselModule } from './carousel/carousel.module';
import { StyleStoriesModule } from './style-stories/style-stories.module';
import { LargeCollectionModule } from './large-collections/large-collection.module';

import { ContactModule } from './contact/contact.module';
import { HealthModule } from './health/health.module';
import { AuditModule } from './audit/audit.module';
import { AdminTeamModule } from './admin-team/admin-team.module';
import { InventoryModule } from './inventory/inventory.module';
import { CategoriesModule } from './categories/categories.module';
import { ReportsModule } from './reports/reports.module';
import { SettingsModule } from './settings/settings.module';
import { MailModule } from './mail/mail.module';
import { WishlistModule } from './wishlist/wishlist.module';
import { AddressesModule } from './addresses/addresses.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRootAsync({
      useFactory: () => ({
        throttlers: [{ ttl: 60_000, limit: 5 }],
        storage: createThrottlerStorage(),
      }),
    }),

    PrismaModule,
    AuthModule,
    AdminModule,
    CustomOrdersModule,
    ProductsModule,
    TryOnModule,
    CustomersModule,
    StallsModule,
    CarouselModule,
    StyleStoriesModule,
    LargeCollectionModule,
    ContactModule,
    HealthModule,
    AuditModule,
    AdminTeamModule,
    InventoryModule,
    CategoriesModule,
    ReportsModule,
    SettingsModule,
    MailModule,
    WishlistModule,
    AddressesModule,
  ],

  controllers: [AppController, OrdersController],

  providers: [AppService, OrdersService],
})
export class AppModule {}
