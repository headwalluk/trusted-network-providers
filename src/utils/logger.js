/**
 * The library's logger: console output gated by a runtime level. 'silent' mutes everything,
 * including errors, so a host application decides what reaches its output (see CLAUDE.md).
 */

/** Level names mapped to severity; a message is written when its severity is at or below the current level. */
export const LOG_LEVELS = Object.freeze({
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
});

/** @typedef {keyof typeof LOG_LEVELS} LogLevel */

const DEFAULT_LOG_LEVEL = 'error';

/** @type {number} */
let currentLevel = LOG_LEVELS[DEFAULT_LOG_LEVEL];

/**
 * True when a string is one of the LOG_LEVELS names.
 * @param {unknown} level
 * @returns {level is LogLevel}
 */
const isLogLevel = (level) => typeof level === 'string' && Object.hasOwn(LOG_LEVELS, level);

/**
 * Sets the logging level; throws on an unknown level.
 * @param {string} level - One of 'silent', 'error', 'warn', 'info', 'debug'
 */
export const setLevel = (level) => {
  if (!isLogLevel(level)) {
    throw new Error(`Invalid log level: ${level}. Must be one of: ${Object.keys(LOG_LEVELS).join(', ')}`);
  }
  currentLevel = LOG_LEVELS[level];
};

/**
 * Returns the current logging level's name.
 * @returns {LogLevel}
 */
export const getLevel = () => {
  const levelNames = /** @type {LogLevel[]} */ (Object.keys(LOG_LEVELS));
  return levelNames.find((name) => LOG_LEVELS[name] === currentLevel) ?? DEFAULT_LOG_LEVEL;
};

/**
 * Writes to stderr at level 'error' and above.
 * @param {...unknown} parts
 */
export const error = (...parts) => {
  if (currentLevel >= LOG_LEVELS.error) {
    console.error(...parts);
  }
};

/**
 * Writes to stderr at level 'warn' and above.
 * @param {...unknown} parts
 */
export const warn = (...parts) => {
  if (currentLevel >= LOG_LEVELS.warn) {
    console.warn(...parts);
  }
};

/**
 * Writes to stdout at level 'info' and above.
 * @param {...unknown} parts
 */
export const info = (...parts) => {
  if (currentLevel >= LOG_LEVELS.info) {
    console.log(...parts);
  }
};

/**
 * Writes to stdout at level 'debug'.
 * @param {...unknown} parts
 */
export const debug = (...parts) => {
  if (currentLevel >= LOG_LEVELS.debug) {
    console.debug(...parts);
  }
};
