import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { CalidadModule } from './calidad/calidad';
import { ComercialModule } from './comercial.module';
import { CotizadorModule } from './cotizador/cotizador';
import { AuditInterceptor } from './common/audit.interceptor';
import { AuthGuard } from './common/auth.guard';
import { EventsModule } from './common/events';
import { DbModule } from './db/db.module';
import { ExpedicionModule } from './expedicion/expedicion';
import { HealthController } from './health/health.controller';
import { ProduccionModule } from './produccion/produccion';
import { RecursosModule } from './recursos/recursos';
import { SistemaModule } from './sistema/sistema.module';
import { StockModule } from './stock/stock';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }), DbModule, AuthModule, EventsModule, SistemaModule,
    ComercialModule, RecursosModule, StockModule, ProduccionModule, CalidadModule, ExpedicionModule, CotizadorModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
