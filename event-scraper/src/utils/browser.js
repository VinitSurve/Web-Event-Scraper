/**
 * Browser management utilities using Puppeteer
 */
const puppeteer = require('puppeteer');
const UserAgent = require('user-agents');
const { sleep } = require('./utils');
require('dotenv').config();

// Browser instance - singleton
let browser = null;

/**
 * Launch browser if not already launched
 * @returns {Promise<puppeteer.Browser>}
 */
const launchBrowser = async () => {
  if (!browser) {
    const headless = process.env.HEADLESS !== 'false';
    
    browser = await puppeteer.launch({
      headless: headless ? 'new' : false,
      args: [
        '--disable-setuid-sandbox',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu',
        '--window-size=1920,1080',
        '--disable-web-security', // Helps with some cross-origin issues
        '--disable-features=IsolateOrigins,site-per-process', // Helps with frames
        '--blink-settings=imagesEnabled=true', // Make sure critical images load
      ],
      defaultViewport: {
        width: 1920,
        height: 1080
      },
      ignoreHTTPSErrors: true // Ignore HTTPS errors that might occur
    });
  }
  return browser;
};

/**
 * Create a new browser page with configured settings
 * @returns {Promise<puppeteer.Page>}
 */
const createPage = async () => {
  const browser = await launchBrowser();
  
  // Create a new page
  const page = await browser.newPage();
  
  // Set navigation timeout from environment variable or default
  const navigationTimeout = parseInt(process.env.NAVIGATION_TIMEOUT || '30000', 10);
  page.setDefaultNavigationTimeout(navigationTimeout);
  
  // Set user agent (always use a modern browser user agent for Meetup)
  if (process.env.ROTATE_USER_AGENTS === 'true') {
    const userAgent = new UserAgent({ deviceCategory: 'desktop', platform: 'Win32' });
    await page.setUserAgent(userAgent.toString());
  } else {
    // Default to a modern Chrome user agent - updated to 2025 version numbers for future-proofing
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/113.0.0.0 Safari/537.36');
  }
  
  // Set extra HTTP headers to look more like a real browser
  await page.setExtraHTTPHeaders({
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.9',
    'Cache-Control': 'max-age=0',
    'sec-ch-ua': '"Google Chrome";v="113", "Chromium";v="113", "Not-A.Brand";v="24"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    'Upgrade-Insecure-Requests': '1'
  });
  
  // Set cookies to avoid certain anti-bot detections
  await page.setCookie({
    name: 'OptanonAlertBoxClosed',
    value: new Date().toISOString(),
    domain: '.meetup.com',
    path: '/',
  });
  
  // Enable JavaScript in the page
  await page.setJavaScriptEnabled(true);
  
  // Set the viewport to desktop size
  await page.setViewport({
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    hasTouch: false,
    isLandscape: true,
    isMobile: false,
  });
  
  // Block unnecessary resources to improve performance,
  // but allow more resources for specific sites to ensure we get all event details
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const resourceType = req.resourceType();
    const url = req.url().toLowerCase();
    const isMeetupUrl = url.includes('meetup.com');
    const isBevyUrl = url.includes('bevy.com');
    const isHack2SkillUrl = url.includes('hack2skill.com') || url.includes('vision.hack2skill');
    
    // For specific platforms, be more permissive to ensure full rendering
    if (isMeetupUrl || isBevyUrl || isHack2SkillUrl) {
      // Allow stylesheets, critical scripts and images for these platforms
      if ((resourceType === 'image' && !url.includes('maps.googleapis') && !url.includes('maps-api') && !url.includes('banner') && !url.includes('logo')) ||
          (resourceType === 'font' && !url.includes('woff')) ||
          url.includes('analytics') || 
          url.includes('tracking') ||
          url.includes('advertisement') ||
          url.includes('facebook.com') ||
          url.includes('google-analytics')) {
        req.abort();
      } else {
        req.continue();
      }
    } else {
      // For other sites, block more aggressively for performance
      if (resourceType === 'image' || 
          resourceType === 'font' || 
          (resourceType === 'stylesheet' && !url.includes('main')) ||
          resourceType === 'media' || 
          url.includes('analytics') || 
          url.includes('tracking') || 
          url.includes('advertisement') ||
          url.includes('ad.') ||
          url.includes('/ads/')) {
        req.abort();
      } else {
        req.continue();
      }
    }
  });

  return page;
};

/**
 * Close a browser page
 * @param {puppeteer.Page} page - Page to close
 * @returns {Promise<void>}
 */
const closePage = async (page) => {
  if (page) {
    try {
      await page.close();
    } catch (err) {
      console.error('Error closing page:', err.message);
    }
  }
};

/**
 * Close the browser instance
 * @returns {Promise<void>}
 */
const close = async () => {
  if (browser) {
    try {
      await browser.close();
      browser = null;
    } catch (err) {
      console.error('Error closing browser:', err.message);
    }
  }
};

module.exports = {
  launchBrowser,
  createPage,
  closePage,
  close
};
