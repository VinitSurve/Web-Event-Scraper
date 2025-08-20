/**
 * Devpost-specific scraper
 */
const moment = require('moment');
const BaseScraper = require('./base');
const { sleep, sanitizeString } = require('../utils/utils');

class DevpostScraper extends BaseScraper {
  /**
   * Constructor for DevpostScraper
   */
  constructor() {
    super();
    this.platform = 'Devpost';
  }

  /**
   * Scrape Devpost event
   * @param {string} url - Devpost event URL
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    try {
      await this.initialize();
      this.url = url;
      
      console.log('Navigating to Devpost URL...');
      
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
          setTimeout(() => { window.scrollBy(0, 1000); }, 500);
          setTimeout(() => { window.scrollBy(0, 1500); }, 1000);
        });
        
        await sleep(3000);
      } catch (err) {
        console.error(`Navigation issue: ${err.message}`);
        // Continue anyway, we might still be able to extract some data
      }
      
      // Extract metadata and structured data
      const metadata = await this.extractMetadata();
      const structuredData = await this.extractStructuredData();
      
      // Log the page title to confirm we're on the right page
      console.log('Page title:', await this.page.title());
      
      // Take a screenshot for debugging
      await this.page.screenshot({ path: 'devpost-debug.png' });
      
      // Extract specific event data
      const eventData = await this.page.evaluate(() => {
        const data = {};
        
        // Helper function to find elements by text content
        const findElementsByText = (text, selector = '*') => {
          const elements = Array.from(document.querySelectorAll(selector));
          return elements.filter(el => el.textContent && el.textContent.includes(text));
        };
        
        // Title extraction - look for main event title
        const titleSelectors = [
          'h1', 
          '.hackathon-title',
          '.challenge-title'
        ];
        
        for (const selector of titleSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            data.title = elements[0].textContent.trim();
            break;
          }
        }
        
        // If still no title, use document title
        if (!data.title) {
          data.title = document.title.replace(' - Devpost', '').trim();
        }
        
        // Description extraction
        data.description = '';
        const overviewSelectors = [
          '.challenge-description',
          '.hackathon-description',
          '.overview',
          '#overview',
          'section p',
          'main p',
          'article p',
          '.content p'
        ];
        
        // First try specific selectors
        for (const selector of overviewSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            // If there are multiple paragraphs, combine them
            if (selector.includes('p') && elements.length > 1) {
              const paragraphs = Array.from(elements)
                .map(p => p.textContent.trim())
                .filter(text => text.length > 20); // Filter out short texts
              
              // If we have at least 2 substantial paragraphs
              if (paragraphs.length >= 2) {
                data.description = paragraphs.join('\n\n');
              } else if (paragraphs.length === 1) {
                data.description = paragraphs[0];
              }
            } else {
              data.description = elements[0].textContent.trim();
            }
            
            if (data.description.length > 100) { // Require longer description
              break;
            }
          }
        }
        
        // Look for "Welcome" or "Requirements" sections
        if (!data.description || data.description.length < 100) {
          const sectionHeaders = [
            'Welcome to',
            'Requirements',
            'What to Build'
          ];
          
          for (const header of sectionHeaders) {
            const elements = findElementsByText(header);
            if (elements.length > 0) {
              const element = elements[0];
              const parent = element.parentElement;
              
              if (parent) {
                // Try to get text from sibling elements or parent's container
                const paragraphs = [];
                let sibling = parent.nextElementSibling;
                
                while (sibling && paragraphs.join('').length < 1000) {
                  if (sibling.tagName === 'P' || sibling.querySelector('p')) {
                    const text = sibling.textContent.trim();
                    if (text.length > 30) {
                      paragraphs.push(text);
                    }
                  }
                  sibling = sibling.nextElementSibling;
                }
                
                if (paragraphs.length > 0) {
                  data.description = paragraphs.join('\n\n');
                  break;
                }
              }
            }
          }
        }
        
        // Get description from "Overview" tab if available
        if (!data.description || data.description.length < 100) {
          const overviewTab = document.querySelector('.tab-content #overview');
          if (overviewTab) {
            const paragraphs = Array.from(overviewTab.querySelectorAll('p'))
              .map(p => p.textContent.trim())
              .filter(text => text.length > 30);
              
            if (paragraphs.length > 0) {
              data.description = paragraphs.join('\n\n');
            }
          }
        }
        
        // Date extraction - look for deadline info
        data.startDateStr = '';
        data.endDateStr = '';
        
        // Look for deadline information in various formats
        const deadlineElements = findElementsByText('Deadline');
        if (deadlineElements.length > 0) {
          // Try to find the date near the deadline text
          const deadlineEl = deadlineElements[0];
          const container = deadlineEl.closest('div, section');
          
          if (container) {
            const dateText = container.textContent.replace('Deadline', '').trim();
            if (dateText) {
              data.endDateStr = dateText;
            }
          }
        }
        
        // Look for specific date or schedule information
        if (!data.endDateStr) {
          const scheduleElements = findElementsByText('View schedule');
          if (scheduleElements.length > 0) {
            const scheduleContainer = scheduleElements[0].closest('div, section');
            if (scheduleContainer) {
              const dateTexts = Array.from(scheduleContainer.querySelectorAll('*'))
                .map(el => el.textContent.trim())
                .filter(text => 
                  /[A-Z][a-z]{2}\s+\d{1,2},?\s+\d{4}/.test(text) || // Jan 1, 2025
                  /\d{1,2}\s+[A-Z][a-z]{2},?\s+\d{4}/.test(text)    // 1 Jan 2025
                );
              
              if (dateTexts.length > 0) {
                data.endDateStr = dateTexts[0];
              }
            }
          }
        }
        
        // Look for specific date formats in the page
        if (!data.endDateStr) {
          const datePatterns = [
            // Sep 16, 2025 @ 12:30am GMT+5:30
            /([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}\s+@\s+[\d:]+(?:am|pm)\s+GMT[+-]\d+(?::\d+)?)/i,
            // September 16, 2025
            /([A-Z][a-z]+\s+\d{1,2},\s+\d{4})/i,
            // 16 Sep 2025
            /(\d{1,2}\s+[A-Z][a-z]+\s+\d{4})/i
          ];
          
          for (const pattern of datePatterns) {
            const bodyText = document.body.textContent;
            const match = bodyText.match(pattern);
            if (match && match[1]) {
              data.endDateStr = match[1].trim();
              break;
            }
          }
        }
        
        // Location extraction
        data.location = '';
        data.fullAddress = '';
        
        // Check for "Online" indicator
        const onlineElements = findElementsByText('Online');
        if (onlineElements.length > 0) {
          data.location = 'Online';
          data.fullAddress = 'Virtual Event';
        } else {
          // Try to find location information
          const venueElements = findElementsByText('Venue details');
          if (venueElements.length > 0) {
            const venueContainer = venueElements[0].closest('div, section');
            if (venueContainer) {
              const addressLines = [];
              // Get all text nodes that might be part of the address
              const textNodes = Array.from(venueContainer.querySelectorAll('*'))
                .filter(el => !el.querySelector('*')) // Get only leaf nodes
                .map(el => el.textContent.trim())
                .filter(text => text.length > 0);
              
              if (textNodes.length > 0) {
                // First line is usually the venue name
                data.location = textNodes[0];
                // Combine all lines for the full address
                data.fullAddress = textNodes.join(', ');
              }
            }
          }
        }
        
        // If still no location, look for other indicators
        if (!data.location) {
          if (document.body.textContent.includes('Virtual') || 
              document.body.textContent.includes('virtual event') || 
              document.body.textContent.includes('remotely')) {
            data.location = 'Online';
            data.fullAddress = 'Virtual Event';
          }
        }
        
        // Prize information extraction
        data.prize = '';
        data.cashPrize = '';
        
        // Look for prize information patterns
        const prizePatterns = [
          /\$([\d,]+)\s+in\s+(?:cash|prizes)/i,
          /\$([\d,]+)\s+cash/i,
          /([\d,]+)\s+in\s+cash/i
        ];
        
        for (const pattern of prizePatterns) {
          const bodyText = document.body.textContent;
          const match = bodyText.match(pattern);
          if (match && match[1]) {
            const amount = match[1].replace(/,/g, '');
            data.prize = `$${amount}`;
            data.cashPrize = `$${amount}`;
            break;
          }
        }
        
        // Check for specific prize sections
        if (!data.prize) {
          const prizeElements = findElementsByText('Prizes');
          if (prizeElements.length > 0) {
            const prizeContainer = prizeElements[0].closest('div, section');
            if (prizeContainer) {
              const prizeText = prizeContainer.textContent;
              const cashMatch = prizeText.match(/\$([\d,]+)/);
              if (cashMatch && cashMatch[1]) {
                data.prize = `$${cashMatch[1]}`;
                data.cashPrize = `$${cashMatch[1]}`;
              }
            }
          }
        }
        
        // Extract participant/attendee count
        data.attendeeCount = '';
        const participantPatterns = [
          /(\d+)\s+participants/i,
          /participants\s+\((\d+)\)/i
        ];
        
        for (const pattern of participantPatterns) {
          const bodyText = document.body.textContent;
          const match = bodyText.match(pattern);
          if (match && match[1]) {
            data.attendeeCount = match[1];
            break;
          }
        }
        
        // Extract organizer information
        data.organizer = '';
        const managedByElements = findElementsByText('Managed by');
        if (managedByElements.length > 0) {
          const container = managedByElements[0].closest('div, section, p');
          if (container) {
            const text = container.textContent.replace('Managed by', '').trim();
            if (text) {
              data.organizer = text;
            }
          }
        }
        
        // If no organizer found, try other patterns
        if (!data.organizer) {
          const sponsoredByElements = findElementsByText('sponsored by');
          if (sponsoredByElements.length > 0) {
            const text = sponsoredByElements[0].textContent;
            const match = text.match(/sponsored\s+by\s+([^,]+)/i);
            if (match && match[1]) {
              data.organizer = match[1].trim();
            }
          }
        }
        
        // Image extraction
        data.imageUrl = '';
        data.coverImageUrl = '';
        
        // Look for large images
        const images = document.querySelectorAll('img');
        let largestArea = 0;
        let largestImg = null;
        
        for (const img of images) {
          if (img.width > 200 && img.height > 100) {
            const area = img.width * img.height;
            if (area > largestArea && !img.src.includes('logo')) {
              largestArea = area;
              largestImg = img;
            }
          }
        }
        
        if (largestImg && largestImg.src) {
          data.imageUrl = largestImg.src;
          data.coverImageUrl = largestImg.src;
        }
        
        // Extract tags/categories
        data.tags = [];
        const possibleTags = [
          'AI', 'Machine Learning', 'Open Ended', 'Beginner Friendly',
          'Web', 'Mobile', 'Game', 'Data', 'API', 'IoT', 'AR/VR',
          'Blockchain', 'Social Good', 'Education', 'Health'
        ];
        
        for (const tag of possibleTags) {
          if (document.body.textContent.includes(tag)) {
            data.tags.push(tag.toLowerCase());
          }
        }
        
        return data;
      });
      
      // Log description length for debugging
      console.log(`Description extracted: ${eventData.description ? eventData.description.length : 0} characters`);
      if (eventData.description) {
        console.log(`Description preview: ${eventData.description.substring(0, 100)}...`);
      }
      
      // Try to parse end date (deadline)
      let endDate = null;
      if (eventData.endDateStr) {
        // Handle various date formats
        endDate = moment(eventData.endDateStr, [
          'MMM D, YYYY @ h:mma Z', // Sep 16, 2025 @ 12:30am GMT+5:30
          'MMMM D, YYYY @ h:mma Z', // September 16, 2025 @ 12:30am GMT+5:30
          'MMM D, YYYY',  // Sep 16, 2025
          'MMMM D, YYYY', // September 16, 2025
          'D MMM YYYY',   // 16 Sep 2025
          'D MMMM YYYY'   // 16 September 2025
        ]);
        
        if (!endDate.isValid()) {
          // Try to extract date from more complex strings
          const dateMatch = eventData.endDateStr.match(/([A-Za-z]+\s+\d{1,2},?\s+\d{4})/);
          if (dateMatch) {
            endDate = moment(dateMatch[1], ['MMM D, YYYY', 'MMMM D, YYYY']);
          }
        }
        
        if (!endDate.isValid()) {
          endDate = null;
        }
      }
      
      // For hackathons, start date might not be explicitly mentioned
      // Use current date as approximate start date if not found
      let startDate = moment();
      
      // Create normalized event data
      const normalizedEvent = {
        title: sanitizeString(eventData.title) || 'Unknown',
        description: sanitizeString(eventData.description, 5000) || 'No description available',
        startDate: startDate.toDate(),
        endDate: endDate ? endDate.toDate() : null,
        location: sanitizeString(eventData.location) || 'Online',
        fullAddress: sanitizeString(eventData.fullAddress) || 'Virtual Event',
        organizer: sanitizeString(eventData.organizer) || 'Devpost',
        imageUrl: eventData.imageUrl || '',
        coverImageUrl: eventData.coverImageUrl || eventData.imageUrl || '',
        url: this.url,
        price: 'Free', // Most hackathons are free to enter
        cashPrize: eventData.cashPrize || null,
        attendeeCount: eventData.attendeeCount || null,
        registrationType: 'Registration Required',
        source: 'devpost.com',
        tags: eventData.tags || [],
        metadata,
        structuredData
      };
      
      return this.normalizeEventData(normalizedEvent, url);
    } catch (err) {
      console.error(`Error scraping Devpost event: ${err.message}`);
      throw new Error(`Failed to scrape Devpost event: ${err.message}`);
    } finally {
      await this.close();
    }
  }
}

module.exports = DevpostScraper;
