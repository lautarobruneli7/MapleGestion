import { Module } from '@nestjs/common';
import { CatalogController } from './catalog/catalog.controller';
import { ClientsController } from './clients/clients.controller';
import { CommissionAgentsController, PaymentMethodsController, QuoteTemplatesController, QuoteTypesController, RejectionReasonsController } from './comercial/catalogs';
import { ComercialExtraController } from './comercial/comercial-extra.controller';
import { Mailer } from './comercial/mailer';
import { QuoteEmailsService } from './comercial/quote-emails.service';
import { OpportunitiesController } from './opportunities/opportunities.controller';
import { OpportunitiesService } from './opportunities/opportunities.service';
import { OrdersController } from './orders/orders.controller';
import { ProductsController } from './products/products.controller';

@Module({
  controllers: [
    ClientsController, ProductsController, CatalogController, OpportunitiesController, OrdersController, ComercialExtraController,
    PaymentMethodsController, QuoteTypesController, CommissionAgentsController, RejectionReasonsController, QuoteTemplatesController,
  ],
  providers: [OpportunitiesService, QuoteEmailsService, Mailer],
  exports: [OpportunitiesService, Mailer],
})
export class ComercialModule {}
