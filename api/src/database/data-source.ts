import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { InitialSchema1734912000000 } from './initial-schema';
import { entities } from './entities';

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities,
  migrations: [InitialSchema1734912000000],
  synchronize: false,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : false,
});
