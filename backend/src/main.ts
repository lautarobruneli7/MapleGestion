import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupSwagger } from './common/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  // Swagger se publica en desarrollo; en producción solo si se pide explícitamente.
  if (process.env.NODE_ENV !== 'production' || process.env.SWAGGER === 'true') setupSwagger(app);
  app.enableCors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173' });
  await app.listen(Number(process.env.PORT ?? 3000));
}
void bootstrap();
