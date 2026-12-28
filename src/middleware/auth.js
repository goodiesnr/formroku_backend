import { verify } from 'hono/jwt';

export const auth = async (c, next) => {
  const header = c.req.header('Authorization');
  if (!header) return c.json({ message: 'Access denied. No token provided.' }, 401);

  const token = header.startsWith('Bearer ') ? header.slice(7) : header;
  try {
    c.set('user', await verify(token, c.env.JWT_SECRET, 'HS256'));
  } catch {
    return c.json({ message: 'Invalid token' }, 400);
  }
  await next();
};

export const isAdmin = (user) => user.role === 'admin';
export const canAccess = (user, ownerId) => user.userId === ownerId || isAdmin(user);
