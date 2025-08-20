/**
 * Utility functions for event scraper
 */

/**
 * Sleep for the specified amount of milliseconds
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
const sleep = (ms) => {
  return new Promise(resolve => setTimeout(resolve, ms));
};

/**
 * Check if a string is a valid URL
 * @param {string} url - URL to validate
 * @returns {boolean} - True if valid URL, false otherwise
 */
const isValidUrl = (url) => {
  try {
    new URL(url);
    return true;
  } catch (err) {
    return false;
  }
};

/**
 * Sanitize a string, removing unwanted characters and limiting length
 * @param {string} str - String to sanitize
 * @param {number} maxLen - Maximum length (default: 1000)
 * @returns {string} - Sanitized string
 */
const sanitizeString = (str, maxLen = 1000) => {
  if (!str) return '';
  
  // Convert to string if it's not already
  const strValue = String(str);
  
  // Remove extra whitespace and trim
  const sanitized = strValue
    .replace(/\s+/g, ' ')
    .trim();
  
  // Limit length
  return sanitized.length > maxLen 
    ? sanitized.substring(0, maxLen) + '...' 
    : sanitized;
};

module.exports = {
  sleep,
  isValidUrl,
  sanitizeString
};
