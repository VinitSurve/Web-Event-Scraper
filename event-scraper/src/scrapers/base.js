/**
 * Base Scraper class for all event scrapers
 */
const { createPage, closePage } = require('../utils/browser');
const { sleep } = require('../utils/utils');
const cheerio = require('cheerio');

class BaseScraper {
  constructor() {
    this.page = null;
  }

  /**
   * Initialize the scraper and create a page
   * @returns {Promise<void>}
   */
  async initialize() {
    this.page = await createPage();
  }

  /**
   * Navigate to a URL
   * @param {string} url - URL to navigate to
   * @param {Object} options - Navigation options
   * @returns {Promise<void>}
   */
  async navigate(url, options = {}) {
    if (!this.page) {
      await this.initialize();
    }

    const defaultOptions = {
      waitUntil: 'networkidle2',
      timeout: parseInt(process.env.NAVIGATION_TIMEOUT || '60000', 10)
    };

    const navigationOptions = { ...defaultOptions, ...options };

    try {
      await this.page.goto(url, navigationOptions);
      
      // Wait a bit for any dynamic content to load
      await sleep(2000);
      
      // Scroll down slightly to trigger lazy loading
      await this.page.evaluate(() => {
        window.scrollBy(0, 300);
      });
      
      await sleep(1000);
    } catch (err) {
      console.error(`Navigation error: ${err.message}`);
      throw new Error(`Failed to navigate to ${url}: ${err.message}`);
    }
  }

  /**
   * Extract metadata from the page (meta tags, Open Graph tags)
   * @returns {Promise<Object>} - Extracted metadata
   */
  async extractMetadata() {
    try {
      return await this.page.evaluate(() => {
        const metadata = {};
        
        // Get all meta tags
        const metaTags = document.querySelectorAll('meta');
        metaTags.forEach(tag => {
          // Get property/name and content
          const property = tag.getAttribute('property') || tag.getAttribute('name');
          const content = tag.getAttribute('content');
          
          if (property && content) {
            // Store in metadata object
            metadata[property] = content;
          }
        });
        
        // Get title
        const title = document.querySelector('title');
        if (title) {
          metadata.title = title.textContent;
        }
        
        return metadata;
      });
    } catch (err) {
      console.error(`Metadata extraction error: ${err.message}`);
      return {};
    }
  }

  /**
   * Extract structured data (JSON-LD) from the page
   * @returns {Promise<Object>} - Structured data
   */
  async extractStructuredData() {
    try {
      return await this.page.evaluate(() => {
        const structuredDataElements = document.querySelectorAll('script[type="application/ld+json"]');
        const data = [];
        
        structuredDataElements.forEach(element => {
          try {
            const parsedData = JSON.parse(element.textContent);
            data.push(parsedData);
          } catch (e) {
            // Skip invalid JSON
          }
        });
        
        return data;
      });
    } catch (err) {
      console.error(`Structured data extraction error: ${err.message}`);
      return [];
    }
  }

  /**
   * Extract HTML content from the page
   * @returns {Promise<string>} - HTML content
   */
  async extractHtml() {
    try {
      return await this.page.content();
    } catch (err) {
      console.error(`HTML extraction error: ${err.message}`);
      return '';
    }
  }
  
  /**
   * Abstract method to scrape an event from a URL
   * @param {string} url - URL to scrape
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    throw new Error('scrape() method must be implemented by subclasses');
  }

  /**
   * Close the page
   * @returns {Promise<void>}
   */
  async close() {
    await closePage(this.page);
    this.page = null;
  }
  
  /**
   * Normalize event data to a common format
   * @param {Object} eventData - Raw event data
   * @param {string} url - Source URL
   * @returns {Object} - Normalized event data
   */
  normalizeEventData(eventData, url) {
    // Extract platform from URL
    let platform = 'unknown';
    try {
      const urlObj = new URL(url);
      const hostname = urlObj.hostname.toLowerCase();
      
      if (hostname.includes('meetup')) {
        platform = 'Meetup';
      } else if (hostname.includes('eventbrite')) {
        platform = 'Eventbrite';
      } else if (hostname.includes('lu.ma') || hostname.includes('luma')) {
        platform = 'Lu.ma';
      } else {
        // Try to extract domain name as platform
        const parts = hostname.split('.');
        if (parts.length > 1) {
          platform = parts[parts.length - 2].charAt(0).toUpperCase() + 
                     parts[parts.length - 2].slice(1);
        }
      }
    } catch (err) {
      // Keep default platform if URL parsing fails
    }
    
    // Default category
    const category = eventData.category || 'Technology';
    
    // Extract tech tags from description or title
    const techTags = this.extractTechTags(eventData.title + ' ' + eventData.description);
    
    return {
      title: eventData.title || 'Untitled Event',
      description: eventData.description || '',
      startDate: eventData.startDate || null,
      endDate: eventData.endDate || null,
      location: eventData.location || null,
      fullAddress: eventData.fullAddress || null,
      latitude: eventData.latitude || null,
      longitude: eventData.longitude || null,
      organizer: eventData.organizer || null,
      imageUrl: eventData.imageUrl || null,
      coverImageUrl: eventData.coverImageUrl || eventData.imageUrl || null,
      url: url,
      price: eventData.price || null,
      cashPrize: eventData.cashPrize || eventData.prize || null,
      attendeeCount: eventData.attendeeCount || null,
      waitlistCount: eventData.waitlistCount || null,
      attendeeStatus: eventData.attendeeStatus || null,
      registrationType: eventData.registrationType || null,
      category: category,
      platform: platform,
      tags: techTags,
      featuredIn: eventData.featuredIn || [],
      metadata: eventData.metadata || {},
      structuredData: eventData.structuredData || []
    };
  }
  
  /**
   * Extract technology-related tags from text
   * @param {string} text - Text to extract tags from
   * @returns {string[]} - Array of tech tags
   */
  extractTechTags(text) {
    if (!text) return [];
    
    const techKeywords = [
      'javascript', 'python', 'java', 'react', 'angular', 'vue', 'nodejs', 'node.js',
      'typescript', 'aws', 'azure', 'gcp', 'cloud', 'devops', 'kubernetes', 'docker',
      'blockchain', 'ai', 'machine learning', 'ml', 'data science', 'ux', 'ui', 'design',
      'web3', 'fullstack', 'frontend', 'backend', 'mobile', 'android', 'ios', 'swift',
      'flutter', 'react native', 'php', 'laravel', 'django', 'ruby', 'rails'
    ];
    
    const tags = [];
    const lowerText = text.toLowerCase();
    
    techKeywords.forEach(keyword => {
      if (lowerText.includes(keyword) && !tags.includes(keyword)) {
        tags.push(keyword);
      }
    });
    
    return tags;
  }
}

module.exports = BaseScraper;
