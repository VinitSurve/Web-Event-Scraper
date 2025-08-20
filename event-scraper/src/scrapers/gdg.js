/**
 * Google Developer Group (GDG) Community-specific scraper
 * Handles events from gdg.community.dev
 */
const moment = require('moment');
const BaseScraper = require('./base');
const { sleep, sanitizeString } = require('../utils/utils');

class GDGScraper extends BaseScraper {
  /**
   * Constructor for GDGScraper
   */
  constructor() {
    super();
    this.platform = 'Google Developer Groups';
  }

  /**
   * Scrape GDG event
   * @param {string} url - GDG event URL
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    try {
      await this.initialize();
      this.url = url;
      
      console.log('Navigating to GDG URL...');
      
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
      
      // Take a screenshot to help with debugging
      await this.page.screenshot({ path: 'gdg-debug.png' });
      
      // Extract metadata and structured data
      const metadata = await this.extractMetadata();
      const structuredData = await this.extractStructuredData();
      
      // Extract specific event data
      const eventData = await this.page.evaluate(() => {
        const data = {};
        
        // Helper function to extract text from elements containing a specific text
        const findElementWithText = (text, tagNames = ['p', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']) => {
          for (const tag of tagNames) {
            const elements = document.querySelectorAll(tag);
            for (const el of elements) {
              if (el.textContent && el.textContent.trim() === text) {
                return el;
              }
            }
          }
          return null;
        };

        // Helper function to extract text from elements containing a substring
        const findElementContainingText = (text, tagNames = ['p', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']) => {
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
        
        // Title - typically the main h1 on the page
        const titleElement = document.querySelector('h1');
        if (titleElement) {
          data.title = titleElement.textContent.trim();
        }
        
        // Description - typically follows after the title
        const descriptionElement = document.querySelector('h1 + div, h1 + p');
        if (descriptionElement) {
          data.description = descriptionElement.textContent.trim();
        }
        
        // Check for a more detailed description in the "About this event" section
        const aboutSection = findElementWithText('About this event');
        if (aboutSection) {
          const aboutParent = aboutSection.parentElement;
          if (aboutParent) {
            const aboutContent = aboutParent.nextElementSibling;
            if (aboutContent) {
              data.description = aboutContent.textContent.trim() || data.description;
            }
          }
        }
        
        // Date/Time
        data.startDateStr = '';
        data.endDateStr = '';
        
        // Look for the When section which typically contains date/time info
        const whenSection = findElementWithText('When');
        if (whenSection) {
          const whenParent = whenSection.parentElement;
          if (whenParent) {
            const dateSection = whenParent.nextElementSibling;
            if (dateSection) {
              const dateText = dateSection.textContent.trim();
              
              // Extract date
              const dateMatch = dateText.match(/([A-Za-z]+, [A-Za-z]+ \d{1,2}, \d{4})/);
              if (dateMatch) {
                const date = dateMatch[1];
                
                // Extract start time
                const startTimeMatch = dateText.match(/(\d{1,2}:\d{2} [AP]M)/);
                if (startTimeMatch) {
                  data.startDateStr = `${date} ${startTimeMatch[1]}`;
                  
                  // Extract end time
                  const endTimeMatch = dateText.match(/– (\d{1,2}:\d{2} [AP]M)/);
                  if (endTimeMatch) {
                    data.endDateStr = `${date} ${endTimeMatch[1]}`;
                  }
                }
              }
            }
          }
        }
        
        // If no date found in the When section, try alternate approaches
        if (!data.startDateStr) {
          // Look for date and time in the page
          const dateTimeRegex = /([A-Za-z]+, [A-Za-z]+ \d{1,2}, \d{4})\s+(\d{1,2}:\d{2} [AP]M)\s+–\s+(\d{1,2}:\d{2} [AP]M)/;
          const fullText = document.body.textContent;
          const matches = fullText.match(dateTimeRegex);
          
          if (matches) {
            data.startDateStr = `${matches[1]} ${matches[2]}`;
            data.endDateStr = `${matches[1]} ${matches[3]}`;
          }
        }
        
        // Location
        data.location = '';
        data.fullAddress = '';
        
        // Look for the Where section which typically contains location info
        const whereSection = findElementWithText('Where');
        if (whereSection) {
          const whereParent = whereSection.parentElement;
          if (whereParent) {
            const locationSection = whereParent.nextElementSibling;
            if (locationSection) {
              data.location = locationSection.textContent.trim();
              data.fullAddress = locationSection.textContent.trim();
            }
          }
        }
        
        // Organizer
        data.organizer = '';
        
        // Look for the Organizers section which typically lists organizers
        const organizersSection = findElementContainingText('Organizer');
        if (organizersSection) {
          const organizerSection = organizersSection.closest('section') || organizersSection.parentElement;
          if (organizerSection) {
            const organizerElements = organizerSection.querySelectorAll('div[role="listitem"]');
            if (organizerElements.length > 0) {
              const organizers = [];
              organizerElements.forEach(el => {
                const name = el.querySelector('h3, h4');
                if (name) {
                  organizers.push(name.textContent.trim());
                }
              });
              
              if (organizers.length > 0) {
                data.organizer = organizers.join(', ');
              }
            }
          }
        }
        
        // If no organizers found, look for a GDG chapter name in the title or URL
        if (!data.organizer) {
          const gdgMatch = window.location.href.match(/gdg-([a-z-]+)/);
          if (gdgMatch) {
            data.organizer = `GDG ${gdgMatch[1].replace(/-/g, ' ').toUpperCase()}`;
          } else {
            data.organizer = 'Google Developer Group';
          }
        }
        
        // Registration type
        data.registrationType = 'Registration Required';
        
        // Look for RSVP or ticket buttons
        const buttons = document.querySelectorAll('button, a');
        for (const button of buttons) {
          if (button.textContent && 
              (button.textContent.includes('RSVP') || 
               button.textContent.includes('Get tickets') || 
               button.textContent.includes('Register'))) {
            data.registrationType = 'RSVP Required';
            break;
          }
        }
        
        // Attendee count
        const rsvpText = document.body.textContent.match(/(\d+)\s+RSVP['']d/);
        if (rsvpText) {
          data.attendeeCount = parseInt(rsvpText[1], 10);
        }
        
        // Price - GDG events are typically free
        data.price = 'Free';
        
        // Check for any price mentions in the page
        if (document.body.textContent.match(/\$\d+|\€\d+|\£\d+|\d+\s+USD/)) {
          data.price = 'Paid';
        }
        
        // Event tags - extract from key themes section
        data.tags = [];
        const keyThemesSection = findElementWithText('Key Themes');
        if (keyThemesSection) {
          const keyThemesParent = keyThemesSection.parentElement;
          if (keyThemesParent) {
            const themeList = keyThemesParent.nextElementSibling;
            if (themeList) {
              const themes = themeList.querySelectorAll('span, div');
              themes.forEach(theme => {
                const themeText = theme.textContent.trim();
                if (themeText && themeText.length > 0) {
                  data.tags.push(themeText.toLowerCase());
                }
              });
            }
          }
        }
        
        // Images - look for event image
        const eventImage = document.querySelector('img[alt*="event"], img[src*="events"]');
        if (eventImage) {
          data.imageUrl = eventImage.src;
        }
        
        // Agenda
        data.agenda = '';
        const agendaSection = findElementWithText('Agenda');
        if (agendaSection) {
          const agendaParent = agendaSection.parentElement;
          if (agendaParent) {
            const agendaItems = agendaParent.querySelectorAll('div[role="listitem"]');
            if (agendaItems.length > 0) {
              const agendaParts = [];
              agendaItems.forEach(item => {
                const time = item.querySelector('span');
                const title = item.querySelector('h3, h4');
                const speaker = item.querySelector('p');
                
                if (time && title) {
                  let agendaItem = `${time.textContent}: ${title.textContent}`;
                  if (speaker) {
                    agendaItem += ` - ${speaker.textContent}`;
                  }
                  agendaParts.push(agendaItem);
                }
              });
              
              if (agendaParts.length > 0) {
                data.agenda = agendaParts.join('\n');
              }
            }
          }
        }
        
        return data;
      });
      
      // Process and merge data from various sources
      const schemaOrgData = this.extractSchemaOrgData(structuredData);
      const jsonLdData = this.extractJsonLdData(structuredData);
      
      // Merge data from different sources
      const mergedData = {
        ...eventData,
        ...schemaOrgData,
        ...jsonLdData,
        title: eventData.title || schemaOrgData.title || jsonLdData.title || 'Unknown',
      };
      
      // Try to parse the date with multiple formats
      let parsedStartDate = null;
      if (mergedData.startDateStr) {
        // Try standard ISO format first
        parsedStartDate = moment(mergedData.startDateStr);
        
        // If that doesn't work, try various formats
        if (!parsedStartDate.isValid()) {
          const dateFormats = [
            'dddd, MMMM D, YYYY h:mm A',
            'MMMM D, YYYY h:mm A',
            'dddd, MMMM Do, YYYY h:mm A',
            'MMMM Do, YYYY h:mm A',
            'ddd, MMM D, YYYY h:mm A',
            'MMM D, YYYY h:mm A',
            'YYYY-MM-DD HH:mm',
            'YYYY/MM/DD HH:mm',
            'DD-MM-YYYY HH:mm',
            'DD/MM/YYYY HH:mm',
          ];
          
          for (const format of dateFormats) {
            parsedStartDate = moment(mergedData.startDateStr, format);
            if (parsedStartDate.isValid()) break;
          }
        }
      }
      
      // Similarly for end date
      let parsedEndDate = null;
      if (mergedData.endDateStr) {
        // Try standard ISO format first
        parsedEndDate = moment(mergedData.endDateStr);
        
        // If that doesn't work, try various formats
        if (!parsedEndDate.isValid()) {
          const dateFormats = [
            'dddd, MMMM D, YYYY h:mm A',
            'MMMM D, YYYY h:mm A',
            'dddd, MMMM Do, YYYY h:mm A',
            'MMMM Do, YYYY h:mm A',
            'ddd, MMM D, YYYY h:mm A',
            'MMM D, YYYY h:mm A',
            'YYYY-MM-DD HH:mm',
            'YYYY/MM/DD HH:mm',
            'DD-MM-YYYY HH:mm',
            'DD/MM/YYYY HH:mm',
          ];
          
          for (const format of dateFormats) {
            parsedEndDate = moment(mergedData.endDateStr, format);
            if (parsedEndDate.isValid()) break;
          }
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
        price: sanitizeString(mergedData.price) || 'Free', // GDG events are typically free
        attendeeCount: mergedData.attendeeCount || null,
        registrationType: mergedData.registrationType || 'RSVP Required',
        waitlistCount: mergedData.waitlistCount || null,
        attendeeStatus: mergedData.attendeeStatus || null,
        agenda: mergedData.agenda || '',
        tags: mergedData.tags || ['technology', 'developers', 'google'], // Default tags for GDG events
        source: 'gdg.community.dev',
        metadata,
        structuredData
      };
      
      // Normalize and return the event data
      return this.normalizeEventData(event, url);
    } catch (err) {
      console.error(`Error scraping GDG event: ${err.message}`);
      throw new Error(`Failed to scrape GDG event: ${err.message}`);
    } finally {
      await this.close();
    }
  }

  /**
   * Extract data from Schema.org JSON-LD
   * @param {Array} structuredData - Array of structured data objects
   * @returns {Object} - Extracted event data
   */
  extractJsonLdData(structuredData) {
    const eventData = {};
    
    try {
      // Find Event object in structured data
      const eventObject = structuredData.find(item => item['@type'] === 'Event');
      
      if (eventObject) {
        // Extract common event properties
        if (eventObject.name) {
          eventData.title = eventObject.name;
        }
        
        if (eventObject.description) {
          eventData.description = eventObject.description;
        }
        
        if (eventObject.startDate) {
          eventData.startDateStr = eventObject.startDate;
        }
        
        if (eventObject.endDate) {
          eventData.endDateStr = eventObject.endDate;
        }
        
        // Location handling
        if (eventObject.location) {
          const location = eventObject.location;
          
          if (typeof location === 'string') {
            eventData.location = location;
            eventData.fullAddress = location;
          } else {
            if (location.name) {
              eventData.location = location.name;
            }
            
            if (location.address) {
              const address = location.address;
              
              if (typeof address === 'string') {
                eventData.fullAddress = address;
              } else {
                // Structured address
                eventData.fullAddress = this.formatAddress(address);
              }
            }
            
            // Extract coordinates if available
            if (location.geo) {
              const geo = location.geo;
              if (geo.latitude && geo.longitude) {
                eventData.latitude = parseFloat(geo.latitude);
                eventData.longitude = parseFloat(geo.longitude);
              }
            }
          }
        }
        
        // Organizer
        if (eventObject.organizer) {
          const organizer = eventObject.organizer;
          
          if (typeof organizer === 'string') {
            eventData.organizer = organizer;
          } else if (organizer.name) {
            eventData.organizer = organizer.name;
          }
        }
        
        // Image
        if (eventObject.image) {
          if (typeof eventObject.image === 'string') {
            eventData.imageUrl = eventObject.image;
          } else if (Array.isArray(eventObject.image) && eventObject.image.length > 0) {
            eventData.imageUrl = typeof eventObject.image[0] === 'string' 
              ? eventObject.image[0] 
              : eventObject.image[0].url;
          } else if (eventObject.image.url) {
            eventData.imageUrl = eventObject.image.url;
          }
        }
      }
    } catch (err) {
      console.error(`Error extracting JSON-LD data: ${err.message}`);
    }
    
    return eventData;
  }

  /**
   * Extract data from Schema.org microdata
   * @param {Array} structuredData - Array of structured data objects
   * @returns {Object} - Extracted event data
   */
  extractSchemaOrgData(structuredData) {
    // Implementation similar to extractJsonLdData if needed
    return {};
  }

  /**
   * Format an address object into a string
   * @param {Object} address - Address object from schema.org
   * @returns {string} - Formatted address
   */
  formatAddress(address) {
    if (typeof address === 'string') {
      return address;
    }
    
    if (address) {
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
}

module.exports = GDGScraper;
