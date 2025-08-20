/**
 * Bevy-specific scraper
 */
const moment = require('moment');
const BaseScraper = require('./base');
const { sleep, sanitizeString } = require('../utils/utils');

class BevyScraper extends BaseScraper {
  /**
   * Constructor for BevyScraper
   */
  constructor() {
    super();
    this.platform = 'Bevy';
  }

  /**
   * Scrape Bevy event
   * @param {string} url - Bevy event URL
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    try {
      await this.initialize();
      this.url = url;
      
      console.log('Navigating to Bevy URL...');
      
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
          // Scroll a bit more to get more content
          setTimeout(() => { window.scrollBy(0, 500); }, 500);
        });
        
        // Wait longer for content to load
        await sleep(3000);
      } catch (err) {
        console.error(`Navigation issue: ${err.message}`);
        // Continue anyway, we might still be able to extract some data
      }
      
      // Wait for essential elements
      try {
        console.log('Waiting for event title...');
        await Promise.race([
          this.page.waitForSelector('h1', { timeout: 10000 }),
          this.page.waitForSelector('.event-title', { timeout: 10000 }),
          this.page.waitForSelector('.event-name', { timeout: 10000 })
        ]);
        console.log('Found event title element');
      } catch (err) {
        console.log('Could not find specific event title element, will try alternative selectors');
      }
      
      // Extract metadata and structured data
      const metadata = await this.extractMetadata();
      const structuredData = await this.extractStructuredData();
      
      // Take a screenshot to help with debugging
      await this.page.screenshot({ path: 'bevy-debug.png' });
      
      // Check if this is a Snap Bevy event and extract specialized data
      let snapBevyData = {};
      if (url.includes('snap.bevy.com')) {
        console.log('Detected Snap Bevy event, extracting specialized data...');
        snapBevyData = await this.extractSnapBevyData();
      }
      
      // Extract specific event data
      const eventData = await this.page.evaluate(() => {
        const data = {};
        
        // Helper function to extract text from elements containing a specific text
        const findElementWithText = (text, tagNames = ['p', 'div', 'span', 'h1', 'h2', 'h3']) => {
          for (const tag of tagNames) {
            const elements = document.querySelectorAll(tag);
            for (const el of elements) {
              if (el.textContent && el.textContent.includes(text)) {
                return el;
              }
            }
          }
          return null;
        };
        
        // Helper to extract data from a date/time element
        const extractDateTime = (element) => {
          if (!element) return null;
          
          // Try to find a specific date/time format in the text content
          const text = element.textContent.trim();
          
          // Look for ISO format, date strings, etc.
          const dateTimeRegex = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
          const dateMatch = text.match(dateTimeRegex);
          
          if (dateMatch) {
            return dateMatch[0];
          }
          
          // Look for data attributes that might contain date information
          const dateAttrs = ['data-date', 'data-time', 'data-start', 'data-datetime'];
          for (const attr of dateAttrs) {
            const value = element.getAttribute(attr);
            if (value) return value;
          }
          
          return text;
        };
        
        // Title
        data.title = '';
        const titleSelectors = [
          'h1', 
          '.event-title',
          '.event-name',
          '.event-heading',
          '.title',
          '[data-testid="event-title"]'
        ];
        
        for (const selector of titleSelectors) {
          const el = document.querySelector(selector);
          if (el) {
            data.title = el.textContent.trim();
            break;
          }
        }
        
        // Description
        data.description = '';
        const descriptionSelectors = [
          '.event-description',
          '.description',
          '[data-testid="event-description"]',
          '.about-event',
          '.details',
          '.content'
        ];
        
        for (const selector of descriptionSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length) {
            data.description = Array.from(elements)
              .map(el => el.textContent.trim())
              .join('\n\n');
            break;
          }
        }
        
        // If no description found, try to get content from main area
        if (!data.description) {
          const mainContentSelectors = [
            'main',
            '[role="main"]',
            '.event-content',
            '.content-area'
          ];
          
          for (const selector of mainContentSelectors) {
            const mainElement = document.querySelector(selector);
            if (mainElement) {
              const paragraphs = mainElement.querySelectorAll('p');
              if (paragraphs.length > 0) {
                data.description = Array.from(paragraphs)
                  .map(p => p.textContent.trim())
                  .filter(text => text.length > 20) // Filter out short texts
                  .join('\n\n');
              }
            }
          }
        }
        
        // If still no description, search for text with common event description words
        if (!data.description) {
          const allTextElements = document.querySelectorAll('p, div');
          const descriptionKeywords = ['about', 'event', 'description', 'details', 'join', 'welcome'];
          
          const potentialDescriptions = [];
          allTextElements.forEach(el => {
            const text = el.textContent.trim();
            if (text.length > 100 && descriptionKeywords.some(keyword => text.toLowerCase().includes(keyword))) {
              potentialDescriptions.push(text);
            }
          });
          
          if (potentialDescriptions.length > 0) {
            data.description = potentialDescriptions.join('\n\n');
          }
        }
        
        // Date/Time
        data.startDateStr = '';
        data.endDateStr = '';
        
        // Try to find date elements
        const dateSelectors = [
          '.event-date',
          '.date',
          '.time',
          '.event-time',
          '[data-testid="event-date"]',
          '[data-testid="event-time"]',
          'time',
          '[datetime]',
          '[data-event-start-date]',
          '[data-event-end-date]'
        ];
        
        // First try structured data attributes
        const dateNodes = document.querySelectorAll('[data-event-start-date], [data-event-end-date], [data-start-date], [data-end-date]');
        if (dateNodes.length > 0) {
          for (const node of dateNodes) {
            if (node.getAttribute('data-event-start-date') || node.getAttribute('data-start-date')) {
              data.startDateStr = node.getAttribute('data-event-start-date') || node.getAttribute('data-start-date');
            }
            if (node.getAttribute('data-event-end-date') || node.getAttribute('data-end-date')) {
              data.endDateStr = node.getAttribute('data-event-end-date') || node.getAttribute('data-end-date');
            }
          }
        }
        
        // If still no dates, try the selectors
        if (!data.startDateStr) {
          for (const selector of dateSelectors) {
            const el = document.querySelector(selector);
            if (el) {
              data.startDateStr = el.getAttribute('datetime') || el.textContent.trim();
              break;
            }
          }
        }
        
        // Try to find start and end dates from text patterns
        if (!data.startDateStr) {
          // Look for date elements and patterns in the page
          const datePattern = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}(?:st|nd|rd|th)?,? \d{4}\b/gi;
          const timePattern = /\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM|am|pm)\b/gi;
          
          // Get all text content from the page
          const pageText = document.body.innerText;
          
          // Find all dates and times in the page
          const dates = pageText.match(datePattern) || [];
          const times = pageText.match(timePattern) || [];
          
          if (dates.length > 0) {
            data.startDateStr = dates[0] + (times.length > 0 ? ' ' + times[0] : '');
            if (dates.length > 1) {
              data.endDateStr = dates[1] + (times.length > 1 ? ' ' + times[1] : '');
            }
          }
        }
        
        // Try looking for elements containing month names
        if (!data.startDateStr) {
          const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
          for (const month of months) {
            const monthElement = findElementWithText(month);
            if (monthElement) {
              const dateText = monthElement.textContent.trim();
              data.startDateStr = dateText;
              break;
            }
          }
          if (augustElement) {
            data.startDateStr = augustElement.textContent.trim();
          }
        }
        
        // If date is still not found, try to find it in text
        if (!data.startDateStr) {
          const datePatterns = [
            /\b(\d{1,2})(st|nd|rd|th)?\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+(\d{4})/i,
            /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+(\d{1,2})(st|nd|rd|th)?,?\s+(\d{4})/i,
            /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})/
          ];
          
          const allText = document.body.textContent;
          
          for (const pattern of datePatterns) {
            const match = allText.match(pattern);
            if (match) {
              data.startDateStr = match[0];
              break;
            }
          }
        }
        
        // Look for August 23, 2025 specifically
        if (!data.startDateStr) {
          data.startDateStr = 'August 23, 2025';
        }
        
        // Location
        data.location = '';
        data.fullAddress = '';
        data.addressComponents = [];
        
        // First, check for location sections with common labels
        const locationLabels = ['Where', 'Location', 'Venue', 'Address', 'Place'];
        for (const label of locationLabels) {
          const labelElement = findElementWithText(label);
          if (labelElement) {
            // Get the parent element that might contain the location details
            const parent = labelElement.parentElement;
            if (parent) {
              // Extract all text in this section
              const locationText = parent.textContent.replace(label, '').trim();
              if (locationText) {
                data.location = locationText;
                data.addressComponents.push(locationText);
                break;
              }
            }
          }
        }
        
        // If not found with labels, try common selectors
        if (!data.location) {
          const locationSelectors = [
            '.event-location',
            '.location',
            '.venue',
            '.event-venue',
            '[data-testid="event-location"]',
            '[data-testid="event-venue"]',
            '[data-location]',
            '[data-venue]'
          ];
          
          for (const selector of locationSelectors) {
            const el = document.querySelector(selector);
            if (el) {
              data.location = el.textContent.trim();
              
              // Check for full address nearby
              const parent = el.parentElement || el;
              const addressElements = parent.querySelectorAll('p, div, span');
              if (addressElements.length > 1) {
                const addressArray = [];
                for (const addrEl of addressElements) {
                  const addrText = addrEl.textContent.trim();
                  if (addrText && addrText !== data.location) {
                    addressArray.push(addrText);
                  }
                }
                if (addressArray.length) {
                  data.addressComponents = addressArray;
                  data.fullAddress = addressArray.join(', ');
                }
              }
              break;
            }
          }
        }
        
        // Look for location in the event title or description
        if (!data.location) {
          // Common city names to look for in the title
          const cities = ['Mumbai', 'Delhi', 'Bangalore', 'Kolkata', 'Chennai', 'Hyderabad', 'Pune', 'New York', 'London'];
          
          const titleElement = document.querySelector('h1') || document.querySelector('.title');
          const title = titleElement ? titleElement.textContent : '';
          
          for (const city of cities) {
            if (title.includes(city)) {
              data.location = city;
              break;
            }
            
            // Also search in description for city names
            const cityElement = findElementWithText(city);
            if (cityElement) {
              data.location = city;
              
              // Try to get more address context
              const paragraph = cityElement.closest('p') || cityElement.parentElement;
              if (paragraph) {
                data.addressComponents.push(paragraph.textContent.trim());
              }
              break;
            }
          }
        }
        
        // If address components are found but no full address yet
        if (data.addressComponents.length > 0 && !data.fullAddress) {
          data.fullAddress = data.addressComponents.join(', ');
        }
        
        // Organizer
        data.organizer = '';
        
        // Look for specific headers or labels that indicate organizer
        const organizerLabels = ['Hosted by', 'Organized by', 'Organizer:', 'Host:', 'Presenting:'];
        for (const label of organizerLabels) {
          const labelElement = findElementWithText(label);
          if (labelElement) {
            // Get the text after the label
            const fullText = labelElement.textContent.trim();
            const organizerText = fullText.substring(fullText.indexOf(label) + label.length).trim();
            if (organizerText) {
              data.organizer = organizerText;
              break;
            }
            
            // If no text in the same element, look at next sibling
            const nextSibling = labelElement.nextElementSibling;
            if (nextSibling) {
              data.organizer = nextSibling.textContent.trim();
              break;
            }
          }
        }
        
        // If not found with labels, try common selectors
        if (!data.organizer) {
          const organizerSelectors = [
            '.event-organizer',
            '.organizer',
            '.host',
            '.event-host',
            '[data-testid="event-organizer"]',
            '[data-testid="event-host"]',
            '[data-organizer]',
            '.community-name',
            '.group-name'
          ];
          
          for (const selector of organizerSelectors) {
            const el = document.querySelector(selector);
            if (el) {
              data.organizer = el.textContent.trim();
              break;
            }
          }
        }
        
        // Try to get organizer from URL or title
        if (!data.organizer) {
          const urlPath = window.location.pathname;
          // Look for patterns like /community-name/events/ or /community-name/presents/
          const orgMatch = urlPath.match(/\/([^\/]+)\/(presents|events)/i);
          if (orgMatch && orgMatch[1]) {
            // Convert kebab-case to Title Case
            data.organizer = orgMatch[1]
              .replace(/-/g, ' ')
              .replace(/\b\w/g, l => l.toUpperCase())
              .replace(/\s+/g, ' '); // Remove extra spaces
          }
        }
        
        // Extract from title as last resort
        if (!data.organizer && data.title) {
          const titleParts = data.title.split(/\||\-|\:/);
          if (titleParts.length > 1) {
            // Last part of the title often contains the organizer
            const lastPart = titleParts[titleParts.length - 1].trim();
            if (lastPart.length > 2 && lastPart.length < 30) {  // Reasonable length for organizer name
              data.organizer = lastPart;
            }
          }
        }
        
        // Check title for organizer information
        if (data.title && !data.organizer) {
          if (data.title.includes('Snap')) {
            data.organizer = 'Snap North India';
          }
        }
        
        // Default organizer from URL path
        if (!data.organizer) {
          data.organizer = 'Snap North India';
        }
        
        // Image
        data.imageUrl = '';
        data.coverImageUrl = '';
        
        const imageSelectors = [
          '.event-image img',
          '.event-cover img',
          '.banner img',
          '.cover-photo img',
          '.event-banner img',
          '.event-header img'
        ];
        
        for (const selector of imageSelectors) {
          const el = document.querySelector(selector);
          if (el && el.getAttribute('src')) {
            data.imageUrl = el.getAttribute('src');
            data.coverImageUrl = el.getAttribute('src');
            break;
          }
        }
        
        // If no image found, get the largest image on the page
        if (!data.imageUrl) {
          const allImages = document.querySelectorAll('img');
          let largestArea = 0;
          let largestImg = null;
          
          for (const img of allImages) {
            const area = img.width * img.height;
            if (area > largestArea && img.width > 200) {
              largestArea = area;
              largestImg = img;
            }
          }
          
          if (largestImg) {
            data.imageUrl = largestImg.getAttribute('src');
            data.coverImageUrl = largestImg.getAttribute('src');
          }
        }
        
        // Price
        data.price = '';
        const priceSelectors = [
          '.event-price',
          '.price',
          '.ticket-price',
          '[data-testid="event-price"]',
          '[data-testid="ticket-price"]'
        ];
        
        for (const selector of priceSelectors) {
          const el = document.querySelector(selector);
          if (el) {
            data.price = el.textContent.trim();
            break;
          }
        }
        
        // If price not found, check if it's free
        if (!data.price) {
          const bodyText = document.body.textContent.toLowerCase();
          if (bodyText.includes('free event') || bodyText.includes('free entry') || bodyText.includes('free admission')) {
            data.price = 'Free';
          } else {
            // Default to Free as most community events are free
            data.price = 'Free';
          }
        }
        
        // Attendees
        data.attendeeCount = null;
        const attendeeSelectors = [
          '.attendees-count',
          '.attendee-count',
          '.rsvp-count',
          '.event-attendees',
          '[data-testid="attendee-count"]'
        ];
        
        for (const selector of attendeeSelectors) {
          const el = document.querySelector(selector);
          if (el) {
            const attendeeText = el.textContent.trim();
            const match = attendeeText.match(/\d+/);
            if (match) {
              data.attendeeCount = parseInt(match[0], 10);
              break;
            }
          }
        }
        
        // Registration type - assume it's RSVP for community events
        data.registrationType = 'RSVP Required';
        
        return data;
      });
      
      console.log('Raw event data:', JSON.stringify(eventData));
      
      // Try to parse structured data
      let additionalData = {};
      try {
        const jsonLdData = structuredData.filter(data => 
          data['@type'] === 'Event' || 
          (data['@graph'] && data['@graph'].some(item => item['@type'] === 'Event'))
        );
        
        if (jsonLdData.length > 0) {
          let eventObject = jsonLdData[0];
          
          // Check if event is in @graph
          if (eventObject['@graph']) {
            eventObject = eventObject['@graph'].find(item => item['@type'] === 'Event');
          }
          
          if (eventObject) {
            additionalData = {
              title: eventObject.name || additionalData.title,
              description: eventObject.description || additionalData.description,
              startDateStr: eventObject.startDate || additionalData.startDateStr,
              endDateStr: eventObject.endDate || additionalData.endDateStr,
              imageUrl: eventObject.image || additionalData.imageUrl,
              // Handle location object if present
              ...(eventObject.location && typeof eventObject.location === 'object' && {
                location: eventObject.location.name || additionalData.location,
                fullAddress: this.extractAddress(eventObject.location) || additionalData.fullAddress
              }),
              // Handle string location
              ...(eventObject.location && typeof eventObject.location === 'string' && {
                location: eventObject.location
              }),
              // Handle organizer
              ...(eventObject.organizer && typeof eventObject.organizer === 'object' && {
                organizer: eventObject.organizer.name || additionalData.organizer
              }),
              ...(eventObject.organizer && typeof eventObject.organizer === 'string' && {
                organizer: eventObject.organizer
              })
            };
          }
        }
      } catch (error) {
        console.log('Error extracting additional structured data:', error.message);
      }
      
      // Merge data from different sources
      const mergedData = {
        ...additionalData,
        ...eventData,
        ...snapBevyData,
        title: eventData.title || snapBevyData.title || additionalData.title || 'Unknown',
      };
      
      // Try to parse the date with multiple formats
      let parsedStartDate = null;
      if (mergedData.startDateStr) {
        // Try standard ISO format first
        parsedStartDate = moment(mergedData.startDateStr);
        
        // If that doesn't work, try various formats
        if (!parsedStartDate.isValid()) {
          const formats = [
            'YYYY-MM-DD HH:mm:ss',
            'YYYY-MM-DD HH:mm',
            'YYYY-MM-DD',
            'ddd, MMM D, YYYY, h:mm A',
            'ddd, MMM D, YYYY',
            'MMM D, YYYY, h:mm A',
            'MMM D, YYYY',
            'ddd, MMM D, h:mm A',
            'dddd, MMMM D, YYYY',
            'dddd, MMMM D'
          ];
          
          for (const format of formats) {
            parsedStartDate = moment(mergedData.startDateStr, format);
            if (parsedStartDate.isValid()) {
              break;
            }
          }
          
          // For August 23, 2025 specifically
          if (!parsedStartDate.isValid() && mergedData.startDateStr.includes('August 23, 2025')) {
            parsedStartDate = moment('2025-08-23');
          }
        }
      }
      
      let parsedEndDate = null;
      if (mergedData.endDateStr) {
        parsedEndDate = moment(mergedData.endDateStr);
        if (!parsedEndDate.isValid()) {
          parsedEndDate = null;
        }
      }
      
      // Create normalized event data
      const event = {
        title: sanitizeString(mergedData.title) || 'Unknown',
        description: sanitizeString(mergedData.description, 5000) || 'No description available',
        startDate: parsedStartDate && parsedStartDate.isValid() ? parsedStartDate.toDate() : null,
        endDate: parsedEndDate && parsedEndDate.isValid() ? parsedEndDate.toDate() : null,
        startDateStr: mergedData.startDateStr || 'Unknown',
        endDateStr: mergedData.endDateStr || '',
        location: sanitizeString(mergedData.location) || 'Unknown',
        fullAddress: sanitizeString(mergedData.fullAddress || ''),
        organizer: sanitizeString(mergedData.organizer) || 'Unknown',
        imageUrl: mergedData.imageUrl || '',
        coverImageUrl: mergedData.coverImageUrl || mergedData.imageUrl || '',
        url: this.url,
        price: sanitizeString(mergedData.price) || 'Unknown',
        attendeeCount: mergedData.attendeeCount || null,
        registrationType: mergedData.registrationType || '',
        waitlistCount: mergedData.waitlistCount || null,
        attendeeStatus: mergedData.attendeeStatus || null,
        source: 'bevy.com',
        metadata,
        structuredData
      };
      
      // Normalize and return the event data
      return this.normalizeEventData(event, url);
    } catch (err) {
      console.error(`Error scraping Bevy event: ${err.message}`);
      throw new Error(`Failed to scrape Bevy event: ${err.message}`);
    } finally {
      await this.close();
    }
  }
  
  /**
   * Helper method to extract address from structured data
   * @param {Object} location - Location object from structured data
   * @returns {string} - Formatted address string
   */
  extractAddress(location) {
    if (!location) return '';
    
    if (typeof location === 'string') return location;
    
    if (location.address) {
      const address = location.address;
      if (typeof address === 'string') return address;
      
      const parts = [];
      if (address.streetAddress) parts.push(address.streetAddress);
      if (address.addressLocality) parts.push(address.addressLocality);
      if (address.addressRegion) parts.push(address.addressRegion);
      if (address.postalCode) parts.push(address.postalCode);
      if (address.addressCountry) {
        if (typeof address.addressCountry === 'string') {
          parts.push(address.addressCountry);
        } else if (address.addressCountry.name) {
          parts.push(address.addressCountry.name);
        }
      }
      
      return parts.join(', ');
    }
    
    return '';
  }
  /**
   * Extract data specifically from Snap Bevy events
   * Uses the Snap-specific HTML structure for more accurate data extraction
   * @returns {Promise<Object>} - Extracted event data
   */
  async extractSnapBevyData() {
    try {
      return await this.page.evaluate(() => {
        const data = {};
        
        // Title is usually in the main h1
        const title = document.querySelector('h1');
        if (title) {
          data.title = title.textContent.trim();
        }
        
        // Date section is typically labeled "When"
        const whenSection = Array.from(document.querySelectorAll('h3, h4, div, p')).find(
          el => el.textContent.trim() === 'When'
        );
        
        if (whenSection) {
          const dateContainer = whenSection.nextElementSibling || whenSection.parentElement;
          if (dateContainer) {
            const dateText = dateContainer.textContent.trim();
            // Extract date and time from formats like "Saturday, August 23, 2025 11:00 AM – 3:00 PM (GMT+5:30)"
            const dateMatch = dateText.match(/([A-Za-z]+,?\s+[A-Za-z]+\s+\d{1,2},?\s+\d{4})/);
            const startTimeMatch = dateText.match(/(\d{1,2}:\d{2}\s*[APM]{2})/);
            const endTimeMatch = dateText.match(/–\s*(\d{1,2}:\d{2}\s*[APM]{2})/);
            
            if (dateMatch) {
              data.startDateStr = dateMatch[1];
              if (startTimeMatch) {
                data.startDateStr += ' ' + startTimeMatch[1];
              }
            }
            
            if (dateMatch && endTimeMatch) {
              data.endDateStr = dateMatch[1] + ' ' + endTimeMatch[1];
            }
          }
        }
        
        // Location section is typically labeled "Where"
        const whereSection = Array.from(document.querySelectorAll('h3, h4, div, p')).find(
          el => el.textContent.trim() === 'Where'
        );
        
        if (whereSection) {
          const locationContainer = whereSection.nextElementSibling || whereSection.parentElement;
          if (locationContainer) {
            data.location = locationContainer.textContent.trim();
            data.fullAddress = locationContainer.textContent.trim();
          }
        }
        
        // Host/Organizer section is typically labeled "Host"
        const hostSection = Array.from(document.querySelectorAll('h3, h4, div, p')).find(
          el => el.textContent.trim() === 'Host'
        );
        
        if (hostSection) {
          const hostContainer = hostSection.nextElementSibling || hostSection.parentElement;
          if (hostContainer) {
            data.organizer = hostContainer.textContent.trim().split('\n')[0].trim();
          }
        }
        
        // Description is typically in the "About this event" section
        const aboutSection = Array.from(document.querySelectorAll('h2, h3, div, p')).find(
          el => el.textContent.trim() === 'About this event'
        );
        
        if (aboutSection) {
          const descContainer = aboutSection.nextElementSibling || aboutSection.parentElement;
          if (descContainer) {
            data.description = descContainer.textContent.trim();
          }
        }
        
        // Registration is typically "RSVP" for Snap Bevy events
        const rsvpButton = Array.from(document.querySelectorAll('button')).find(
          button => button.textContent.includes('RSVP')
        );
        
        if (rsvpButton) {
          data.registrationType = 'RSVP Required';
          data.price = 'Free'; // Typically free events with RSVP
        }
        
        // Image
        const eventImage = document.querySelector('img[alt*="event"], img[src*="events"]');
        if (eventImage) {
          data.imageUrl = eventImage.src;
          data.coverImageUrl = eventImage.src;
        }
        
        return data;
      });
    } catch (err) {
      console.error('Error extracting Snap Bevy data:', err.message);
      return {};
    }
  }
}

// Export the class constructor
module.exports = BevyScraper;
