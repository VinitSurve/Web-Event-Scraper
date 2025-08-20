/**
 * Generic scraper for unsupported platforms
 */
const moment = require('moment');
const axios = require('axios');
const cheerio = require('cheerio');
const BaseScraper = require('./base');
const { sleep, sanitizeString } = require('../utils/utils');

class GenericScraper extends BaseScraper {
  /**
   * Scrape generic event
   * @param {string} url - Event URL
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    try {
      await this.initialize();
      await this.navigate(url);
      
      // Extract metadata and structured data
      const metadata = await this.extractMetadata();
      const structuredData = await this.extractStructuredData();
      const html = await this.extractHtml();
      
      // Extract data using Puppeteer
      const puppeteerData = await this.extractWithPuppeteer();
      
      // Extract data using Cheerio as fallback
      const cheerioData = this.extractWithCheerio(html);
      
      // Merge data with preference to Puppeteer data
      const eventData = {
        title: puppeteerData.title || cheerioData.title || metadata['og:title'] || metadata.title || '',
        description: puppeteerData.description || cheerioData.description || metadata['og:description'] || metadata.description || '',
        startDateStr: puppeteerData.startDateStr || cheerioData.startDateStr || '',
        endDateStr: puppeteerData.endDateStr || cheerioData.endDateStr || '',
        location: puppeteerData.location || cheerioData.location || '',
        organizer: puppeteerData.organizer || cheerioData.organizer || '',
        imageUrl: puppeteerData.imageUrl || cheerioData.imageUrl || metadata['og:image'] || '',
        price: puppeteerData.price || cheerioData.price || '',
        attendeeCount: puppeteerData.attendeeCount || cheerioData.attendeeCount || null
      };
      
      // Parse dates
      let startDate = null;
      let endDate = null;
      
      if (eventData.startDateStr) {
        try {
          startDate = moment(eventData.startDateStr).toISOString();
        } catch (err) {
          console.log('Could not parse start date:', eventData.startDateStr);
        }
      }
      
      if (eventData.endDateStr) {
        try {
          endDate = moment(eventData.endDateStr).toISOString();
        } catch (err) {
          console.log('Could not parse end date:', eventData.endDateStr);
        }
      }
      
      // Create normalized event data
      const event = {
        title: sanitizeString(eventData.title),
        description: sanitizeString(eventData.description, 5000),
        startDate,
        endDate,
        location: sanitizeString(eventData.location),
        organizer: sanitizeString(eventData.organizer),
        imageUrl: eventData.imageUrl,
        price: sanitizeString(eventData.price),
        attendeeCount: eventData.attendeeCount,
        metadata,
        structuredData
      };
      
      // Normalize and return the event data
      return this.normalizeEventData(event, url);
    } catch (err) {
      console.error(`Error scraping generic event: ${err.message}`);
      throw new Error(`Failed to scrape event: ${err.message}`);
    } finally {
      await this.close();
    }
  }
  
  /**
   * Extract event data using Puppeteer
   * @returns {Promise<Object>} - Event data
   */
  async extractWithPuppeteer() {
    return await this.page.evaluate(() => {
      const data = {};
      
      // Title - try multiple common selectors
      const titleSelectors = [
        'h1', '.title', '.event-title', '.event-name', '[itemprop="name"]',
        '[property="og:title"]', '.heading', '.header-title'
      ];
      
      for (const selector of titleSelectors) {
        const element = document.querySelector(selector);
        if (element) {
          data.title = element.textContent.trim();
          break;
        }
      }
      
      // Description
      const descSelectors = [
        '.description', '.event-description', '[itemprop="description"]',
        '.about', '.details', '.content', '.event-details'
      ];
      
      for (const selector of descSelectors) {
        const element = document.querySelector(selector);
        if (element) {
          data.description = element.innerText.trim();
          break;
        }
      }
      
      // Date/Time
      const dateSelectors = [
        'time', '[itemprop="startDate"]', '.date', '.event-date',
        '.datetime', '.event-time', '.schedule'
      ];
      
      for (const selector of dateSelectors) {
        const element = document.querySelector(selector);
        if (element) {
          data.startDateStr = element.getAttribute('datetime') || element.textContent.trim();
          break;
        }
      }
      
      // End date
      const endDateElement = document.querySelector('[itemprop="endDate"]') || document.querySelector('.end-date');
      if (endDateElement) {
        data.endDateStr = endDateElement.getAttribute('datetime') || endDateElement.textContent.trim();
      }
      
      // Location
      const locationSelectors = [
        '[itemprop="location"]', '.location', '.venue', '.place',
        '.event-location', '.address'
      ];
      
      for (const selector of locationSelectors) {
        const element = document.querySelector(selector);
        if (element) {
          data.location = element.textContent.trim();
          break;
        }
      }
      
      // Check if it's online
      if (data.location && data.location.toLowerCase().includes('online')) {
        data.location = 'Online';
      }
      
      // Organizer
      const organizerSelectors = [
        '[itemprop="organizer"]', '.organizer', '.host',
        '.event-organizer', '.publisher', '.author'
      ];
      
      for (const selector of organizerSelectors) {
        const element = document.querySelector(selector);
        if (element) {
          data.organizer = element.textContent.trim();
          break;
        }
      }
      
      // Image
      const imageSelectors = [
        '[itemprop="image"]', '.event-image', '.cover-image',
        '.banner', '.featured-image', '.hero-image'
      ];
      
      for (const selector of imageSelectors) {
        const element = document.querySelector(selector);
        if (element && element.tagName === 'IMG') {
          data.imageUrl = element.getAttribute('src');
          break;
        } else if (element) {
          const img = element.querySelector('img');
          if (img) {
            data.imageUrl = img.getAttribute('src');
            break;
          }
        }
      }
      
      // Price
      const priceSelectors = [
        '[itemprop="price"]', '.price', '.ticket-price',
        '.event-price', '.cost', '.fee'
      ];
      
      for (const selector of priceSelectors) {
        const element = document.querySelector(selector);
        if (element) {
          data.price = element.textContent.trim();
          break;
        }
      }
      
      // Attendee count
      const attendeeSelectors = [
        '.attendees', '.rsvp-count', '.participants',
        '.going', '.registered'
      ];
      
      for (const selector of attendeeSelectors) {
        const element = document.querySelector(selector);
        if (element) {
          const attendeeText = element.textContent.trim();
          const match = attendeeText.match(/\\d+/);
          if (match) {
            data.attendeeCount = parseInt(match[0], 10);
            break;
          }
        }
      }
      
      return data;
    });
  }
  
  /**
   * Extract event data using Cheerio (fallback method)
   * @param {string} html - HTML content
   * @returns {Object} - Event data
   */
  extractWithCheerio(html) {
    const data = {};
    const $ = cheerio.load(html);
    
    // Title
    data.title = $('h1').first().text().trim() ||
                 $('.title').first().text().trim() ||
                 $('[itemprop="name"]').first().text().trim() ||
                 '';
                 
    // Description
    data.description = $('.description').text().trim() ||
                      $('[itemprop="description"]').text().trim() ||
                      $('.about, .details, .content').text().trim() ||
                      '';
                      
    // Date/Time
    const timeElement = $('time');
    if (timeElement.length) {
      data.startDateStr = timeElement.attr('datetime') || timeElement.text().trim();
    } else {
      data.startDateStr = $('[itemprop="startDate"]').attr('content') ||
                         $('.date, .event-date').text().trim() ||
                         '';
    }
    
    data.endDateStr = $('[itemprop="endDate"]').attr('content') || 
                     $('.end-date').text().trim() || 
                     '';
                     
    // Location
    data.location = $('[itemprop="location"]').text().trim() ||
                   $('.location, .venue, .place').text().trim() ||
                   '';
                   
    // Organizer
    data.organizer = $('[itemprop="organizer"]').text().trim() ||
                    $('.organizer, .host, .author').text().trim() ||
                    '';
                    
    // Image
    data.imageUrl = $('[itemprop="image"]').attr('src') ||
                   $('.event-image img, .cover-image img').attr('src') ||
                   $('meta[property="og:image"]').attr('content') ||
                   '';
                   
    // Price
    data.price = $('[itemprop="price"]').text().trim() ||
                $('.price, .ticket-price').text().trim() ||
                '';
                
    // Attendee count
    const attendeeText = $('.attendees, .rsvp-count').text().trim();
    if (attendeeText) {
      const match = attendeeText.match(/\d+/);
      if (match) {
        data.attendeeCount = parseInt(match[0], 10);
      }
    }
    
    return data;
  }
}

module.exports = GenericScraper;
