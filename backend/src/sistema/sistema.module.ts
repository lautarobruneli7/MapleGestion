import { Global, Module } from '@nestjs/common';
import { Notifier } from '../common/notify';
import { SistemaController } from './sistema.controller';

@Global()
@Module({ controllers: [SistemaController], providers: [Notifier], exports: [Notifier] })
export class SistemaModule {}
