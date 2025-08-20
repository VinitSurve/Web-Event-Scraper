/**
 * Unstop-specific scraper for events and hackathons
 */
const moment = require('moment');
const BaseScraper = require('./base');
const { sleep, sanitizeString } = require('../utils/utils');

class UnstopScraper extends BaseScraper {
  /**
   * Constructor for UnstopScraper
   */
  constructor() {
    super();
    this.platform = 'Unstop';
  }

  /**
   * Scrape Unstop event
   * @param {string} url - Unstop event URL
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    try {
      await this.initialize();
      this.url = url;
      
      console.log('Navigating to Unstop URL...');
      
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
          // Scroll more to get full content
          setTimeout(() => { window.scrollBy(0, 1000); }, 500);
          setTimeout(() => { window.scrollBy(0, 1000); }, 1000);
        });
        
        // Wait longer for content to load
        await sleep(3000);
      } catch (err) {
        console.error(`Navigation issue: ${err.message}`);
        // Continue anyway, we might still be able to extract some data
      }
      
      // Take a screenshot to help with debugging
      await this.page.screenshot({ path: 'unstop-debug.png' });
      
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
        
        // Get the title of the event
        const titleElement = document.querySelector('h1');
        if (titleElement) {
          data.title = titleElement.textContent.trim();
        } else {
          // Fallback to meta title
          const metaTitle = document.querySelector('meta[property="og:title"]');
          if (metaTitle) {
            data.title = metaTitle.getAttribute('content');
          } else {
            data.title = document.title;
          }
        }
        
        // Get the description of the event
        data.description = '';
        
        // Look for sections that might contain event descriptions
        const descriptionSections = [
          ...findElementsByText('About this event'),
          ...findElementsByText('Everything you need to know'),
          ...findElementsByText('Details')
        ];
        
        if (descriptionSections.length > 0) {
          for (const section of descriptionSections) {
            // Try to find a parent or following element with substantial content
            const parent = section.parentElement;
            if (parent) {
              const nextSibling = parent.nextElementSibling;
              if (nextSibling && nextSibling.textContent.trim().length > 100) {
                data.description = nextSibling.textContent.trim();
                break;
              }
              
              // Try to find description within the section's container
              const container = parent.closest('section, div.container, div.wrapper');
              if (container) {
                const paragraphs = container.querySelectorAll('p, div.description');
                for (const p of paragraphs) {
                  if (p.textContent.trim().length > 100) {
                    data.description = p.textContent.trim();
                    break;
                  }
                }
                
                if (data.description) break;
              }
            }
          }
        }
        
        // If no description found, look for large text blocks
        if (!data.description) {
          const paragraphs = document.querySelectorAll('p, div.description');
          for (const p of paragraphs) {
            if (p.textContent.trim().length > 150) {
              data.description = p.textContent.trim();
              break;
            }
          }
        }
        
        // Extract dates
        data.startDateStr = '';
        data.endDateStr = '';
        
        // Look for date information in various formats
        const dateElements = [
          ...findElementsByText('Start:'),
          ...findElementsByText('End:'),
          ...findElementsByText('Dates & Deadlines')
        ];
        
        for (const dateEl of dateElements) {
          const text = dateEl.textContent.trim();
          
          // Look for date patterns like "12 Aug 25" or "12 Aug 25, 12:00 AM IST"
          const datePattern = /(\d{1,2}\s+[A-Za-z]{3}\s+\d{2}(?:,\s+\d{1,2}:\d{2}\s+[AP]M\s+[A-Z]{3})?)/g;
          const matches = text.match(datePattern);
          
          if (matches) {
            // If we find dates, assign the first to start and last to end
            if (!data.startDateStr && matches.length > 0) {
              data.startDateStr = matches[0];
            }
            
            if (matches.length > 1) {
              data.endDateStr = matches[matches.length - 1];
            }
          }
        }
        
        // If we still don't have dates, try looking in the entire document
        if (!data.startDateStr || !data.endDateStr) {
          const bodyText = document.body.textContent;
          const datePattern = /(\d{1,2}\s+[A-Za-z]{3}\s+\d{2}(?:,\s+\d{1,2}:\d{2}\s+[AP]M\s+[A-Z]{3})?)/g;
          const matches = bodyText.match(datePattern);
          
          if (matches) {
            // If we find dates, assign the first to start and last to end
            if (!data.startDateStr && matches.length > 0) {
              data.startDateStr = matches[0];
            }
            
            if (!data.endDateStr && matches.length > 1) {
              data.endDateStr = matches[matches.length - 1];
            }
          }
        }
        
        // Extract location information
        data.location = '';
        data.fullAddress = '';
        
        // Look for location/venue information
        const locationElements = [
          ...findElementsByText('Location:'),
          ...findElementsByText('Venue:'),
          ...findElementsByText('Where:')
        ];
        
        for (const locationEl of locationElements) {
          const parent = locationEl.parentElement;
          if (parent) {
            // Check if location is in the same element
            if (locationEl.textContent.includes(':')) {
              const locationText = locationEl.textContent.split(':')[1].trim();
              if (locationText.length > 3) {
                data.location = locationText;
                data.fullAddress = locationText;
                break;
              }
            }
            
            // Check next sibling for location
            const nextSibling = parent.nextElementSibling;
            if (nextSibling) {
              const locationText = nextSibling.textContent.trim();
              if (locationText.length > 3) {
                data.location = locationText;
                data.fullAddress = locationText;
                break;
              }
            }
          }
        }
        
        // If no location found yet, look for address blocks
        if (!data.location) {
          const addressElements = document.querySelectorAll('address');
          if (addressElements.length > 0) {
            data.location = addressElements[0].textContent.trim();
            data.fullAddress = addressElements[0].textContent.trim();
          }
        }
        
        // Try to extract venue from the body text
        if (!data.location) {
          const bodyText = document.body.textContent;
          const venueMatch = bodyText.match(/(?:venue|location|where|address):\s*([^,]+,\s*[^,]+,\s*[^,]+)/i);
          if (venueMatch) {
            data.location = venueMatch[1].trim();
            data.fullAddress = venueMatch[1].trim();
          }
        }
        
        // Organizer extraction
        data.organizer = '';
        
        // Look for organizer information
        const organizerElements = [
          ...findElementsByText('Organizer'),
          ...findElementsByText('Hosted by'),
          ...document.querySelectorAll('.organizer, .host')
        ];
        
        for (const organizerEl of organizerElements) {
          if (organizerEl.tagName === 'IMG') {
            const alt = organizerEl.getAttribute('alt');
            if (alt && alt.length > 1) {
              data.organizer = alt;
              break;
            }
          } else {
            const organizerText = organizerEl.textContent.trim();
            
            // If there's a label like "Organizer:", extract the value
            if (organizerText.includes(':')) {
              data.organizer = organizerText.split(':')[1].trim();
              break;
            } else if (organizerText.includes('Organizer') || organizerText.includes('Hosted by')) {
              // Try to find adjacent text that might be the organizer name
              const parent = organizerEl.parentElement;
              if (parent) {
                const siblings = parent.children;
                for (const sibling of siblings) {
                  if (sibling !== organizerEl && sibling.textContent.trim().length > 0) {
                    data.organizer = sibling.textContent.trim();
                    break;
                  }
                }
              }
            } else if (organizerEl.classList.contains('organizer') || organizerEl.classList.contains('host')) {
              data.organizer = organizerText;
              break;
            }
          }
        }
        
        // If still no organizer, try to extract from meta data
        if (!data.organizer) {
          const metaPublisher = document.querySelector('meta[property="og:site_name"]');
          if (metaPublisher) {
            data.organizer = metaPublisher.getAttribute('content');
          }
        }
        
        // If all else fails, use the site domain
        if (!data.organizer) {
          data.organizer = window.location.hostname.replace('www.', '').split('.')[0];
          // Capitalize first letter
          data.organizer = data.organizer.charAt(0).toUpperCase() + data.organizer.slice(1);
        }
        
        // Extract event type and category
        data.eventType = '';
        
        // Look for event type indicators
        const eventTypes = ['Hackathon', 'Coding Challenge', 'Workshop', 'Conference', 'Webinar', 'Competition'];
        for (const type of eventTypes) {
          const typeElements = findElementsByText(type);
          if (typeElements.length > 0) {
            data.eventType = type;
            break;
          }
        }
        
        // If no specific type found, default to generic event
        if (!data.eventType) {
          data.eventType = 'Event';
        }
        
        // Price and registration extraction
        data.price = 'Unknown';
        data.registrationType = 'Registration Required';
        
        // Check for free event indicators
        const freeTexts = findElementsByText('Free');
        for (const element of freeTexts) {
          // Only consider elements with just "Free" or very short text
          if (element.textContent.trim().length < 10) {
            data.price = 'Free';
            break;
          }
        }
        
        // Look for registration fee
        const regFeeElements = findElementsByText('Registration Fee');
        for (const element of regFeeElements) {
          const text = element.textContent;
          const feeMatch = text.match(/(?:Registration Fee|Fee)[:\s]*([₹$€£]\s*[\d,]+)/i);
          if (feeMatch) {
            data.price = feeMatch[1].trim();
            break;
          }
        }
        
        // Check for registration fee mentions in the entire text
        if (data.price === 'Unknown') {
          const bodyText = document.body.textContent;
          const feePattern = /(?:Registration Fee|Fee)[:\s]*([₹$€£]\s*[\d,]+)/i;
          const feeMatch = bodyText.match(feePattern);
          if (feeMatch) {
            data.price = feeMatch[1].trim();
          }
        }
        
        // Extract cash prize information
        data.cashPrize = '';
        
        // Look for prize sections
        const prizeElements = [
          ...findElementsByText('Prize'),
          ...findElementsByText('Total Prize'),
          ...findElementsByText('Prize pool'),
          ...findElementsByText('Prizes worth')
        ];
        
        for (const element of prizeElements) {
          const text = element.textContent;
          
          // Try to extract prize amount with currency
          const prizeMatch = text.match(/([₹$€£]\s*[\d,]+(?:\s*lakhs?)?)/i);
          if (prizeMatch) {
            data.cashPrize = prizeMatch[1].trim();
            break;
          }
          
          // Look for "worth" phrase
          const worthMatch = text.match(/worth\s+([₹$€£]\s*[\d,]+(?:\s*lakhs?)?)/i);
          if (worthMatch) {
            data.cashPrize = worthMatch[1].trim();
            break;
          }
          
          // Check if there's a numeric value nearby
          const numericMatch = text.match(/([\d,]+)/);
          if (numericMatch && element.textContent.toLowerCase().includes('prize')) {
            const amountStr = numericMatch[1].trim();
            // If we can't find a currency symbol, default to INR
            data.cashPrize = '₹' + amountStr;
            break;
          }
        }
        
        // If no prize found yet, check the entire document
        if (!data.cashPrize) {
          const bodyText = document.body.textContent;
          const prizePatterns = [
            /prizes?\s+worth\s+([₹$€£]\s*[\d,]+(?:\s*lakhs?)?)/i,
            /total\s+prize\s+([₹$€£]\s*[\d,]+(?:\s*lakhs?)?)/i,
            /prize\s+pool\s+of\s+([₹$€£]\s*[\d,]+(?:\s*lakhs?)?)/i,
            /cash\s+prizes?:\s*([₹$€£]\s*[\d,]+(?:\s*lakhs?)?)/i
          ];
          
          for (const pattern of prizePatterns) {
            const match = bodyText.match(pattern);
            if (match) {
              data.cashPrize = match[1].trim();
              break;
            }
          }
        }
        
        // Extract tags or categories
        data.tags = [];
        
        // Look for keywords, categories or tags
        const tagSections = [
          ...findElementsByText('Tags:'),
          ...findElementsByText('Categories:'),
          ...findElementsByText('Topics:'),
          ...findElementsByText('Key Themes:')
        ];
        
        for (const section of tagSections) {
          const parent = section.parentElement;
          if (parent) {
            // Try to find tag elements
            const tagElements = parent.querySelectorAll('span.tag, a.tag, .badge, .chip');
            if (tagElements.length > 0) {
              for (const tag of tagElements) {
                const tagText = tag.textContent.trim();
                if (tagText && tagText.length > 1) {
                  data.tags.push(tagText.toLowerCase());
                }
              }
            }
            
            // If no specific tag elements, try next sibling
            if (data.tags.length === 0) {
              const nextSibling = parent.nextElementSibling;
              if (nextSibling) {
                const tagText = nextSibling.textContent.trim();
                // Split by commas or other common separators
                const tagArray = tagText.split(/,|;|\|/).map(t => t.trim().toLowerCase());
                data.tags = tagArray.filter(t => t.length > 1);
              }
            }
            
            if (data.tags.length > 0) break;
          }
        }
        
        // If no tags found, extract some from the title or description
        if (data.tags.length === 0) {
          const commonTags = ['tech', 'coding', 'hackathon', 'innovation', 'competition', 'challenge', 'ai', 'machine learning', 'data science', 'web', 'mobile', 'blockchain', 'cloud', 'iot'];
          
          for (const tag of commonTags) {
            if ((data.title && data.title.toLowerCase().includes(tag)) || 
                (data.description && data.description.toLowerCase().includes(tag))) {
              data.tags.push(tag);
            }
          }
          
          // Add event type as a tag if available
          if (data.eventType && data.eventType !== 'Event') {
            data.tags.push(data.eventType.toLowerCase());
          }
        }
        
        // Get image URL
        data.imageUrl = '';
        
        // First check for OG image
        const ogImage = document.querySelector('meta[property="og:image"]');
        if (ogImage) {
          data.imageUrl = ogImage.getAttribute('content');
        } else {
          // Then look for a prominent image
          const images = Array.from(document.querySelectorAll('img')).filter(img => {
            const src = img.getAttribute('src');
            const width = img.offsetWidth;
            const height = img.offsetHeight;
            return src && width > 200 && height > 150 && !src.includes('logo');
          });
          
          if (images.length > 0) {
            data.imageUrl = images[0].getAttribute('src');
          }
        }
        
        return data;
      });
      
      // Process dates
      let startDate = null;
      let endDate = null;
      
      if (eventData.startDateStr) {
        startDate = this.parseUnstopDate(eventData.startDateStr);
      }
      
      if (eventData.endDateStr) {
        endDate = this.parseUnstopDate(eventData.endDateStr);
      }
      
      // Normalize the data
      const event = {
        title: sanitizeString(eventData.title) || 'Unknown',
        description: sanitizeString(eventData.description, 5000) || 'No description available',
        startDate,
        endDate,
        location: sanitizeString(eventData.location) || 'Online',
        fullAddress: sanitizeString(eventData.fullAddress) || sanitizeString(eventData.location) || '',
        organizer: sanitizeString(eventData.organizer) || 'Unstop',
        imageUrl: eventData.imageUrl || '',
        coverImageUrl: eventData.imageUrl || '',
        url: this.url,
        price: sanitizeString(eventData.price) || 'Unknown',
        cashPrize: sanitizeString(eventData.cashPrize) || '',
        attendeeCount: null,
        registrationType: eventData.registrationType || 'Registration Required',
        tags: eventData.tags || [],
        metadata,
        structuredData
      };
      
      // Normalize and return the event data
      return this.normalizeEventData(event, url);
    } catch (err) {
      console.error(`Error scraping Unstop event: ${err.message}`);
      throw new Error(`Failed to scrape Unstop event: ${err.message}`);
    } finally {
      await this.close();
    }
  }
  
  /**
   * Parse Unstop date formats like "12 Aug 25, 12:00 AM IST"
   * @param {string} dateStr - Date string to parse
   * @returns {Date|null} - Parsed date or null
   */
  parseUnstopDate(dateStr) {
    if (!dateStr) return null;
    
    try {
      // Common Unstop date format: "12 Aug 25, 12:00 AM IST"
      const formats = [
        'DD MMM YY, hh:mm A Z', // 12 Aug 25, 12:00 AM IST
        'DD MMM YY, hh:mm A',   // 12 Aug 25, 12:00 AM
        'DD MMM YY',            // 12 Aug 25
        'D MMM YY, hh:mm A Z',  // 1 Aug 25, 12:00 AM IST
        'D MMM YY, hh:mm A',    // 1 Aug 25, 12:00 AM
        'D MMM YY'              // 1 Aug 25
      ];
      
      for (const format of formats) {
        const parsedDate = moment(dateStr, format);
        if (parsedDate.isValid()) {
          return parsedDate.toDate();
        }
      }
      
      // Try direct parsing as fallback
      const directParsed = moment(dateStr);
      if (directParsed.isValid()) {
        return directParsed.toDate();
      }
    } catch (error) {
      console.error(`Error parsing date '${dateStr}':`, error);
    }
    
    return null;
  }
}

module.exports = UnstopScraper;
