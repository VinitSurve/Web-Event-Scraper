/**
 * Eventbrite-specific scraper
 */
const moment = require('moment');
const BaseScraper = require('./base');
const { sleep, sanitizeString } = require('../utils/utils');

class EventbriteScraper extends BaseScraper {
  /**
   * Scrape Eventbrite event
   * @param {string} url - Eventbrite event URL
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    try {
      await this.initialize();
      await this.navigate(url);
      
      // Wait for essential elements
      try {
        await this.page.waitForSelector('[data-automation="listing-title"]', { timeout: 5000 });
      } catch (err) {
        console.log('Could not find event title element, will try alternative selectors');
      }
      
      // Extract metadata and structured data
      const metadata = await this.extractMetadata();
      const structuredData = await this.extractStructuredData();
      
      // Extract specific event data
      const eventData = await this.page.evaluate(() => {
        const data = {};
        
        // Title
        data.title = '';
        const titleElement = document.querySelector('[data-automation="listing-title"]') || 
                             document.querySelector('.event-title') ||
                             document.querySelector('h1');
        if (titleElement) {
          data.title = titleElement.textContent.trim();
        }
        
        // Description
        data.description = '';
        const descriptionElement = document.querySelector('[data-automation="listing-event-description"]') ||
                                  document.querySelector('.listing-info__body') ||
                                  document.querySelector('.has-user-generated-content');
        if (descriptionElement) {
          data.description = descriptionElement.innerText.trim();
        }
        
        // Date/Time
        data.startDateStr = '';
        data.endDateStr = '';
        
        // Try microdata first
        const startDateMicrodata = document.querySelector('[itemprop="startDate"]');
        const endDateMicrodata = document.querySelector('[itemprop="endDate"]');
        
        if (startDateMicrodata) {
          data.startDateStr = startDateMicrodata.getAttribute('content') || startDateMicrodata.textContent;
        }
        
        if (endDateMicrodata) {
          data.endDateStr = endDateMicrodata.getAttribute('content') || endDateMicrodata.textContent;
        }
        
        // Try structured elements if microdata failed
        if (!data.startDateStr) {
          const dateElement = document.querySelector('.event-details__data-date') ||
                             document.querySelector('[data-automation="event-details-time"]');
          if (dateElement) {
            data.startDateStr = dateElement.textContent.trim();
          }
        }
        
        // Location
        data.location = '';
        const locationElement = document.querySelector('.event-details__data-location') ||
                               document.querySelector('[data-automation="event-details-location"]') ||
                               document.querySelector('.location-info__address');
        if (locationElement) {
          data.location = locationElement.textContent.trim();
          // Check if it's online
          if (data.location.toLowerCase().includes('online')) {
            data.location = 'Online';
          }
        }
        
        // Organizer
        data.organizer = '';
        const organizerElement = document.querySelector('.listing-organizer-name') ||
                                document.querySelector('[data-automation="event-details-organizer"]') ||
                                document.querySelector('.organizer-info__name');
        if (organizerElement) {
          data.organizer = organizerElement.textContent.trim();
        }
        
        // Image
        data.imageUrl = '';
        const imageElement = document.querySelector('.listing-hero img') ||
                            document.querySelector('[data-automation="event-details-image"]') ||
                            document.querySelector('.event-listing-hero-image');
        if (imageElement) {
          data.imageUrl = imageElement.getAttribute('src');
        }
        
        // Price
        data.price = '';
        const priceElement = document.querySelector('.js-display-price') ||
                            document.querySelector('[data-automation="event-details-price"]');
        if (priceElement) {
          data.price = priceElement.textContent.trim();
          if (data.price.toLowerCase().includes('free')) {
            data.price = 'Free';
          }
        }
        
        // Attendees
        data.attendeeCount = null;
        const attendeeElement = document.querySelector('.js-quantity_selector__tickets-quantity') ||
                              document.querySelector('.tickets-remaining');
        if (attendeeElement) {
          const attendeeText = attendeeElement.textContent.trim();
          const match = attendeeText.match(/\d+/);
          if (match) {
            data.attendeeCount = parseInt(match[0], 10);
          }
        }
        
        return data;
      });
      
      // Parse dates
      let startDate = null;
      let endDate = null;
      
      if (eventData.startDateStr) {
        startDate = moment(eventData.startDateStr).toISOString();
      }
      
      if (eventData.endDateStr) {
        endDate = moment(eventData.endDateStr).toISOString();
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
      console.error(`Error scraping Eventbrite event: ${err.message}`);
      throw new Error(`Failed to scrape Eventbrite event: ${err.message}`);
    } finally {
      await this.close();
    }
  }
}

module.exports = EventbriteScraper;
