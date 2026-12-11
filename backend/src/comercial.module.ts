import { Module } from '@nestjs/common';
import { CatalogController } from './catalog/catalog.controller';
import { ClientsController } from './clients/clients.controller';
import { OpportunitiesController } from './opportunities/opportunities.controller';
import { OpportunitiesService } from './opportunities/opportunities.service';
import { OrdersController } from './orders/orders.controller';
import { ProductsController } from './products/products.controller';

@Module({
  controllers: [ClientsController, ProductsController, CatalogController, OpportunitiesController, OrdersController],
  providers: [OpportunitiesService],
})
export class ComercialModule {}
