// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

export {
  DEFAULT_ALPHABET,
  DEFAULT_LENGTH,
  DEFAULT_PREFIXES,
  DEFAULT_SEPARATOR,
  IdGenerator,
  idgen,
} from "./idgen.js";

export type { Id, IdGeneratorOptions, Prefixes } from "./idgen.js";

export {
  UUID_MAX,
  UUID_NAMESPACES,
  UUID_NIL,
  UuidGenerator,
  uuidgen,
} from "./uuid.js";

export type {
  Uuid,
  UuidGenerateVersion,
  UuidGeneratorOptions,
  UuidOutput,
  UuidVersion,
} from "./uuid.js";

export {
  createOTPGenerator,
  MemoryStorage,
  OTP_CHARSETS,
  OTP_DEFAULTS,
  OTP_MAX_LENGTH,
  OTPGenerator,
} from "./otp.js";

export type {
  OTPAlgorithm,
  OTPGeneratorConfig,
  OTPOptions,
  OTPRecord,
  StorageAdapter,
  VerifyResult,
} from "./otp.js";

export {
  createULIDGenerator,
  generateULID,
  ULIDGenerator,
  ULID_ALPHABET,
  ULID_BYTES,
  ULID_LENGTH,
  ULID_MAX_TIME,
  ULID_MIN_TIME,
  ULID_RANDOM_LENGTH,
  ULID_TIME_LENGTH,
  ulidgen,
  isULID,
} from "./ulid.js";

export type { ULID, ULIDGeneratorConfig, ULIDOptions } from "./ulid.js";

export {
  createSnowflakeGenerator,
  generateSnowflake,
  isSnowflake,
  SNOWFLAKE_DEFAULT_EPOCH,
  SNOWFLAKE_DEFAULT_MAX_CLOCK_DRIFT,
  SNOWFLAKE_MAX_NODE_ID,
  SNOWFLAKE_MAX_SEQUENCE,
  SNOWFLAKE_MAX_TIMESTAMP_OFFSET,
  SNOWFLAKE_NODE_BITS,
  SNOWFLAKE_SEQUENCE_BITS,
  SNOWFLAKE_TIMESTAMP_BITS,
  SnowflakeGenerator,
  snowflakegen,
} from "./snowflake.js";

export type { Snowflake, SnowflakeGeneratorOptions } from "./snowflake.js";

export {
  CUID_DEFAULT_LENGTH,
  CUID_MAX_LENGTH,
  CUID_MIN_LENGTH,
  CuidGenerator,
  createCuidGenerator,
  cuidgen,
  generateCuid,
  isCuid,
} from "./cuid.js";

export type { CuidGeneratorOptions, CuidValidationOptions } from "./cuid.js";
