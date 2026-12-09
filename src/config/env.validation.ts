// src/config/env.validation.ts

//import * as Joi from 'joi';
import Joi from 'joi';

export interface EnvVars {
  NODE_ENV: 'development' | 'production' | 'test';
  PORT: number;
  API_PREFIX: string;
  CORS_ORIGIN: string;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  BCRYPT_SALT_ROUNDS: number;
  STORE_NAME: string;
  TAX_RATE: number;
}

export const envValidationSchema = Joi.object<EnvVars>({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().default(3000),
  API_PREFIX: Joi.string().default('api'),
  CORS_ORIGIN: Joi.string().default('http://localhost:3000'),
  DATABASE_URL: Joi.string().required(),
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('8h'),
  BCRYPT_SALT_ROUNDS: Joi.number().integer().min(8).max(15).default(10),
  STORE_NAME: Joi.string().default('PeruStore POS & E-commerce'),
  TAX_RATE: Joi.number().min(0).max(1).default(0.18),
});
