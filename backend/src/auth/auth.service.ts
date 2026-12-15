import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { users, User } from '../db/schema';

const DUMMY_HASH = bcrypt.hashSync('contraseña-inexistente', 12);

export type PublicUser = Pick<User, 'id' | 'email' | 'name' | 'role'>;
export const toPublic = (u: User): PublicUser => ({ id: u.id, email: u.email, name: u.name, role: u.role });

@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly db: Db, private readonly jwt: JwtService) {}

  async login(email: string, password: string) {
    const [user] = await this.db.select().from(users).where(eq(users.email, email.toLowerCase()));
    // Se compara siempre (contra un hash ficticio si el email no existe) para que el tiempo
    // de respuesta no revele qué emails están registrados.
    const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    const ok = user?.active && valid;
    if (!ok) throw new UnauthorizedException('Credenciales inválidas');
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    return { accessToken, user: toPublic(user) };
  }

  async findById(id: string) {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    if (!user?.active) throw new UnauthorizedException();
    return toPublic(user);
  }
}
