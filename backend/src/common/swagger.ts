import { INestApplication } from '@nestjs/common';
import { ApiBody, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { z, ZodType } from 'zod';

/** Convierte un esquema zod (el mismo que valida el endpoint) a JSON Schema para Swagger. */
export function zodToOpenApi(schema: ZodType): Record<string, unknown> {
  try {
    const { $schema: _s, ...json } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
    return json;
  } catch {
    return { type: 'object' };
  }
}

/** Documenta el cuerpo de un endpoint a partir de su esquema zod, sin duplicar la validación en DTOs. */
export const ApiZodBody = (schema: ZodType) => ApiBody({ schema: zodToOpenApi(schema) as never });

/**
 * Publica Swagger en /api/docs. Las etiquetas salen del primer segmento de la ruta
 * (clients, orders, invoices…), así que los endpoints nuevos quedan agrupados solos.
 */
export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('MapleGestion API')
    .setDescription('API del sistema de gestión. Todas las rutas exigen token Bearer salvo login, health y la página pública de cotización.')
    .setVersion('0.1.0')
    .addBearerAuth()
    .addSecurityRequirements('bearer')
    .build();
  const doc = SwaggerModule.createDocument(app, config);
  for (const [path, ops] of Object.entries(doc.paths)) {
    const tag = path.split('/').filter(Boolean)[1] ?? 'api';
    for (const op of Object.values(ops) as { tags?: string[] }[]) {
      if (op && typeof op === 'object') op.tags = [tag];
    }
  }
  SwaggerModule.setup('api/docs', app, doc);
}
