/**
 * Hack2Skill-specific scraper
 */
const moment = require('moment');
const BaseScraper = require('./base');
const { sleep, sanitizeString } = require('../utils/utils');

class Hack2SkillScraper extends BaseScraper {
  /**
   * Constructor for Hack2SkillScraper
   */
  constructor() {
    super();
    this.platform = 'Hack2Skill';
  }

  /**
   * Scrape Hack2Skill event
   * @param {string} url - Hack2Skill event URL
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    try {
      await this.initialize();
      this.url = url;
      
      console.log('Navigating to Hack2Skill URL...');
      
      try {
        await this.page.goto(url, { 
          waitUntil: 'domcontentloaded',
          timeout: parseInt(process.env.NAVIGATION_TIMEOUT || '60000', 10)
        });
        
        // Wait for the page to stabilize
        await sleep(3000);
        
        console.log('Initial page load complete, waiting for content...');
        
        // Scroll to trigger lazy loading
        await this.page.evaluate(() => {
          window.scrollBy(0, 500);
          setTimeout(() => { window.scrollBy(0, 500); }, 500);
        });
        
        await sleep(2000);
      } catch (err) {
        console.error(`Navigation issue: ${err.message}`);
        // Continue anyway, we might still be able to extract some data
      }
      
      // Extract metadata and structured data
      const metadata = await this.extractMetadata();
      const structuredData = await this.extractStructuredData();
      
      // Extract specific event data
      const eventData = await this.page.evaluate(() => {
        const data = {};
        
        // Helper function to find elements by text content
        const findElementsByText = (text, selector = '*') => {
          const elements = Array.from(document.querySelectorAll(selector));
          return elements.filter(el => el.textContent && el.textContent.includes(text));
        };
        
        // Title extraction - look for h1 or page title
        data.title = '';
        const titleSelectors = ['h1', '.event-title', '.hackathon-title', '.page-title'];
        
        for (const selector of titleSelectors) {
          const el = document.querySelector(selector);
          if (el) {
            data.title = el.textContent.trim();
            break;
          }
        }
        
        // If still no title, use document title
        if (!data.title) {
          data.title = document.title;
        }
        
        // Description extraction - look for overview section
        data.description = '';
        const overviewElements = findElementsByText('Overview');
        if (overviewElements.length > 0) {
          const overviewEl = overviewElements[0];
          const parent = overviewEl.parentElement;
          
          if (parent) {
            // Try to find description in the next sibling
            let sibling = parent.nextElementSibling;
            if (sibling) {
              data.description = sibling.textContent.trim();
            }
            
            // If still no description, try parent's next sibling
            if (!data.description && parent.parentElement) {
              sibling = parent.parentElement.nextElementSibling;
              if (sibling) {
                data.description = sibling.textContent.trim();
              }
            }
          }
        }
        
        // If still no description, look for any section with substantial text
        if (!data.description) {
          const paragraphs = document.querySelectorAll('p');
          for (const p of paragraphs) {
            const text = p.textContent.trim();
            if (text.length > 100) {
              data.description = text;
              break;
            }
          }
        }
        
        // Date extraction
        data.startDateStr = '';
        data.endDateStr = '';
        
        // Try to find dates in timeline section
        const timelineElements = findElementsByText('Timeline');
        if (timelineElements.length > 0) {
          const dateElements = findElementsByText('20', 'div, span, p');
          for (const dateEl of dateElements) {
            const text = dateEl.textContent.trim();
            const dateMatch = text.match(/(\w+\s+\d{1,2},?\s+\d{4})/);
            if (dateMatch) {
              // If no start date yet, this is the start date
              if (!data.startDateStr) {
                data.startDateStr = dateMatch[1];
              } else {
                // If we already have a start date, this must be the end date
                data.endDateStr = dateMatch[1];
                break;
              }
            }
          }
        }
        
        // If no end date found yet, try to extract it from the page content
        if (!data.endDateStr) {
          const bodyText = document.body.textContent;
          // Look for common date patterns
          const dateMatches = bodyText.match(/(\w+\s+\d{1,2},?\s+\d{4})/g) || [];
          if (dateMatches.length >= 2) {
            if (!data.startDateStr) {
              data.startDateStr = dateMatches[0];
            }
            data.endDateStr = dateMatches[dateMatches.length - 1];
          }
        }
        
        // Location extraction - usually online for hackathons
        data.location = 'Online';
        
        // Check if it's explicitly mentioned as online
        const bodyText = document.body.textContent;
        if (bodyText.match(/\bonline\b/i)) {
          data.location = 'Online';
        }
        
        // Check if there's a specific venue mentioned
        const venueElements = findElementsByText('Venue');
        if (venueElements.length > 0) {
          const venueEl = venueElements[0];
          const parent = venueEl.parentElement;
          
          if (parent) {
            const sibling = parent.nextElementSibling;
            if (sibling) {
              data.location = sibling.textContent.trim();
            }
          }
        }
        
        // Organizer extraction
        data.organizer = 'Hack2Skill';
        
        const hostElements = findElementsByText('Host', 'h1, h2, h3, h4, h5');
        if (hostElements.length > 0) {
          const hostEl = hostElements[0];
          const parent = hostEl.parentElement;
          
          if (parent) {
            const sibling = parent.nextElementSibling;
            if (sibling) {
              data.organizer = sibling.textContent.trim();
            }
          }
        }
        
        // Event type extraction - hackathons, webinars, etc.
        data.eventType = 'Hackathon';
        
        if (bodyText.match(/\bwebinar\b/i)) {
          data.eventType = 'Webinar';
        }
        
        // Registration type extraction
        data.registrationType = '';
        
        // Check for registration buttons/links
        const registerElements = document.querySelectorAll('a[href*="register"], button');
        for (const el of registerElements) {
          if (el.textContent && el.textContent.toLowerCase().includes('register')) {
            data.registrationType = 'Registration Required';
            break;
          }
        }
        
        // Price and cash prize extraction
        data.price = '';
        data.cashPrize = '';
        
        // Check if event is free
        if (bodyText.match(/\bfree\b/i)) {
          data.price = 'Free';
        }
        
        // Check for registration fee mentions
        const feeMatch = bodyText.match(/registration fee:?\s*([₹$€£])\s*(\d+[\d,.]*)/i);
        if (feeMatch) {
          data.price = feeMatch[0].replace(/registration fee:?/i, '').trim();
        }
        
        // Look for cash prize mentions in the entire document
        const cashPrizeElements = findElementsByText('prize', 'h1, h2, h3, p, div');
        for (const element of cashPrizeElements) {
          const text = element.textContent.trim();
          // Look for cash amounts in various formats
          const cashMatch = text.match(/([₹$€£]\s*\d+[\d,.]*\s*(lakhs?|crores?)?)/i);
          if (cashMatch) {
            data.cashPrize = cashMatch[0].trim();
            break;
          }
        }
        
        // If no prize found yet, try more general search
        if (!data.cashPrize) {
          // Look for cash prize patterns in the full body text
          const prizePatterns = [
            /prize\s*worth\s*([₹$€£]\s*\d+[\d,.]*\s*(lakhs?|crores?)?)/i,
            /cash\s*prize\s*worth\s*([₹$€£]\s*\d+[\d,.]*)/i,
            /total\s*cash\s*prize\s*worth\s*([₹$€£]\s*\d+[\d,.]*)/i,
            /prizes?\s*worth\s*([₹$€£]\s*\d+[\d,.]*)/i,
            /([₹$€£]\s*\d+[\d,.]*\s*lakhs?)/i
          ];
          
          for (const pattern of prizePatterns) {
            const match = bodyText.match(pattern);
            if (match) {
              data.cashPrize = match[0].trim();
              break;
            }
          }
        }
        
        return data;
      });
      
      console.log('Raw event data:', JSON.stringify(eventData));
      
      // Parse dates
      let startDate = null;
      let endDate = null;
      
      if (eventData.startDateStr) {
        startDate = this.parseFlexibleDate(eventData.startDateStr);
      }
      
      if (eventData.endDateStr) {
        endDate = this.parseFlexibleDate(eventData.endDateStr);
      }
      
      // Create normalized event data
      const event = {
        title: sanitizeString(eventData.title) || 'Unknown',
        description: sanitizeString(eventData.description, 5000) || 'No description available',
        startDate,
        endDate,
        location: sanitizeString(eventData.location) || 'Online',
        organizer: sanitizeString(eventData.organizer) || 'Hack2Skill',
        imageUrl: metadata['og:image'] || '',
        price: sanitizeString(eventData.price) || 'Unknown',
        cashPrize: sanitizeString(eventData.cashPrize) || '',
        attendeeCount: null,
        registrationType: eventData.registrationType || 'Registration Required',
        url: this.url,
        eventType: eventData.eventType || 'Hackathon',
        metadata,
        structuredData
      };
      
      // Normalize and return the event data
      return this.normalizeEventData(event, url);
    } catch (err) {
      console.error(`Error scraping Hack2Skill event: ${err.message}`);
      throw new Error(`Failed to scrape Hack2Skill event: ${err.message}`);
    } finally {
      await this.close();
    }
  }
  
  /**
   * Parse date string in various formats
   * @param {string} dateStr - Date string to parse
   * @returns {Date|null} - Parsed date or null
   */
  parseFlexibleDate(dateStr) {
    if (!dateStr) return null;
    
    try {
      // Try direct parsing first
      let parsedDate = moment(dateStr);
      
      // If that doesn't work, try various formats
      if (!parsedDate.isValid()) {
        const formats = [
          'MMMM D, YYYY',
          'MMM D, YYYY',
          'MMMM DD, YYYY',
          'MMM DD, YYYY',
          'D MMMM, YYYY',
          'DD MMMM, YYYY',
          'D MMM, YYYY',
          'DD MMM, YYYY',
          'YYYY-MM-DD'
        ];
        
        for (const format of formats) {
          parsedDate = moment(dateStr, format);
          if (parsedDate.isValid()) break;
        }
      }
      
      return parsedDate.isValid() ? parsedDate.toDate() : null;
    } catch (error) {
      console.log('Error parsing date:', error.message);
    }
    
    return null;
  }
}

module.exports = Hack2SkillScraper;
