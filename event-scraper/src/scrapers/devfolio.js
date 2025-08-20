/**
 * Devfolio-specific scraper
 */
const moment = require('moment');
const BaseScraper = require('./base');
const { sleep, sanitizeString } = require('../utils/utils');

class DevfolioScraper extends BaseScraper {
  /**
   * Constructor for DevfolioScraper
   */
  constructor() {
    super();
    this.platform = 'Devfolio';
  }

  /**
   * Scrape Devfolio event
   * @param {string} url - Devfolio event URL
   * @returns {Promise<Object>} - Event data
   */
  async scrape(url) {
    try {
      await this.initialize();
      this.url = url;
      
      console.log('Navigating to Devfolio URL...');
      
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
      await this.page.screenshot({ path: 'devfolio-debug.png' });
      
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
          '[data-testid="event-title"]',
          '.hackathon-title',
          '.event-title'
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
          data.title = document.title.replace(' - Devfolio', '').trim();
        }
        
        // Description extraction
        data.description = '';
        const overviewSelectors = [
          '.event-description',
          '.hackathon-description',
          '.overview',
          '#overview',
          '[data-testid="event-description"]',
          'section p',
          'main p',
          'article p',
          '.content p',
          '[id*="description"] p',
          '[class*="description"] p',
          'div[role="main"] p'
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
        
        // Look for more specific content like "About" section
        if (!data.description || data.description.length < 100) {
          const aboutSections = [
            'About the hackathon',
            'About this hackathon',
            'About',
            'Event details'
          ];
          
          for (const section of aboutSections) {
            const elements = findElementsByText(section);
            if (elements.length > 0) {
              // Try to get the container that might have the description
              const element = elements[0];
              const container = element.parentElement?.parentElement || element.parentElement;
              
              if (container) {
                const paragraphs = container.querySelectorAll('p');
                if (paragraphs.length > 0) {
                  const descParagraphs = Array.from(paragraphs)
                    .map(p => p.textContent.trim())
                    .filter(text => text.length > 30)
                    .join('\n\n');
                  
                  if (descParagraphs.length > data.description.length) {
                    data.description = descParagraphs;
                    break;
                  }
                }
              }
            }
          }
        }
        
        // If not found, look for sections with "Overview" or similar headings
        if (!data.description) {
          const overviewElements = findElementsByText('Overview');
          if (overviewElements.length > 0) {
            // Get parent or nearby element that might contain the description
            const overviewEl = overviewElements[0];
            const parent = overviewEl.parentElement;
            
            if (parent) {
              // Try to find description in the next sibling
              let sibling = parent.nextElementSibling;
              if (sibling) {
                data.description = sibling.textContent.trim();
              }
              
              // If still no description, try parent's container
              if (!data.description && parent.parentElement) {
                const container = parent.parentElement;
                const paragraphs = container.querySelectorAll('p');
                if (paragraphs.length > 0) {
                  data.description = Array.from(paragraphs)
                    .map(p => p.textContent.trim())
                    .join('\n\n');
                }
              }
            }
          }
        }
        
        // If still no description, look for text about "Join India's brightest minds" or other common phrases
        if (!data.description) {
          // Common phrases found in Devfolio hackathon descriptions
          const descriptiveTexts = [
            "Join India's brightest minds",
            "Join the brightest minds",
            "Calling all developers",
            "Calling all hackers",
            "Join us for",
            "Welcome to",
            "We're excited to",
            "Get ready for",
            "A hackathon for"
          ];
          
          // Look for each phrase
          let foundPhrase = false;
          for (const phrase of descriptiveTexts) {
            const elements = findElementsByText(phrase);
            if (elements.length > 0) {
              // Try to get the paragraph containing this text or nearby paragraphs
              const element = elements[0];
              const paragraph = element.closest('p') || element;
              
              if (paragraph) {
                data.description = paragraph.textContent.trim();
                
                // Try to get more context from surrounding paragraphs
                const parent = paragraph.parentElement;
                if (parent) {
                  const allParagraphs = parent.querySelectorAll('p');
                  if (allParagraphs.length > 1) {
                    data.description = Array.from(allParagraphs)
                      .map(p => p.textContent.trim())
                      .filter(text => text.length > 30)
                      .join('\n\n');
                  }
                }
                
                foundPhrase = true;
                break;
              }
            }
          }
          
          // If we didn't find any of our common phrases, try a broader approach
          if (!foundPhrase) {
            // Get all paragraphs with substantial text
            const paragraphs = document.querySelectorAll('p');
            const meaningfulParagraphs = Array.from(paragraphs)
              .filter(p => p.textContent.trim().length > 50)
              .map(p => p.textContent.trim());
              
            if (meaningfulParagraphs.length > 0) {
              data.description = meaningfulParagraphs.join('\n\n');
            }
          }
          
          // Absolute last resort - grab meaningful text from the page
          if (!data.description || data.description.length < 100) {
            // Look for divs with substantial amount of text
            const divs = document.querySelectorAll('div');
            let longestText = '';
            
            for (const div of divs) {
              const text = div.textContent.trim();
              // Check if this div contains enough text and seems like a paragraph (not navigation, etc.)
              if (text.length > 150 && 
                  text.length > longestText.length &&
                  !div.querySelector('ul, ol, nav, header, footer')) {
                longestText = text;
              }
            }
            
            if (longestText && longestText.length > data.description.length) {
              data.description = longestText;
            }
          }
        }
        
        // If still no description, grab what you can from "What you can expect" section
        if (!data.description) {
          const expectSections = findElementsByText('What you can expect');
          if (expectSections.length > 0) {
            const section = expectSections[0].closest('section') || 
                          expectSections[0].closest('div');
            
            if (section) {
              const liElements = section.querySelectorAll('li');
              if (liElements.length > 0) {
                data.description = "What you can expect:\n" + Array.from(liElements)
                  .map(li => "- " + li.textContent.trim())
                  .join('\n');
              }
            }
          }
        }
        
        // Date extraction - look for date elements or text
        data.startDateStr = '';
        data.endDateStr = '';
        
        // Look for date information in various formats
        const dateSelectors = [
          '.event-date',
          '.hackathon-date',
          '.date-info',
          '[data-testid="event-date"]'
        ];
        
        // Check for specific date elements
        for (const selector of dateSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            const dateText = elements[0].textContent.trim();
            
            // Try to parse start and end dates
            if (dateText) {
              if (dateText.includes('-')) {
                const [start, end] = dateText.split('-').map(d => d.trim());
                data.startDateStr = start;
                data.endDateStr = end;
              } else {
                data.startDateStr = dateText;
              }
              break;
            }
          }
        }
        
        // If dates not found in specific elements, look for text with date patterns
        if (!data.startDateStr) {
          const runsPhrases = findElementsByText('Runs from');
          if (runsPhrases.length > 0) {
            const runsText = runsPhrases[0].textContent;
            const dateMatch = runsText.match(/Runs from\s+([\w\s\d,-]+)/i);
            
            if (dateMatch && dateMatch[1]) {
              if (dateMatch[1].includes('-')) {
                const [start, end] = dateMatch[1].split('-').map(d => d.trim());
                data.startDateStr = start;
                data.endDateStr = end;
              } else {
                data.startDateStr = dateMatch[1].trim();
              }
            }
          }
        }
        
        // Look for specific month and year patterns
        if (!data.startDateStr) {
          const monthYearPattern = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s*-\s*\d{1,2},?\s+\d{4}/gi;
          const bodyText = document.body.textContent;
          const matches = bodyText.match(monthYearPattern);
          
          if (matches && matches.length > 0) {
            // Format: "Aug 13 - 31, 2025"
            const dateRange = matches[0];
            
            if (dateRange.includes('-')) {
              const parts = dateRange.split('-').map(p => p.trim());
              const month = dateRange.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i)[0];
              const year = dateRange.match(/\d{4}/)[0];
              
              const startDay = parts[0].match(/\d+/)[0];
              const endDay = parts[1].match(/\d+/)[0];
              
              data.startDateStr = `${month} ${startDay}, ${year}`;
              data.endDateStr = `${month} ${endDay}, ${year}`;
            } else {
              data.startDateStr = dateRange;
            }
          }
        }
        
        // Location extraction
        data.location = '';
        data.fullAddress = '';
        
        const locationSelectors = [
          '.event-location',
          '.hackathon-location',
          '[data-testid="event-location"]'
        ];
        
        // Try specific selectors first
        for (const selector of locationSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            data.location = elements[0].textContent.trim();
            data.fullAddress = data.location;
            break;
          }
        }
        
        // Look for location information in text
        if (!data.location) {
          const happeningText = findElementsByText('Happening');
          if (happeningText.length > 0) {
            const text = happeningText[0].textContent;
            const match = text.match(/Happening\s+(.*)/i);
            if (match && match[1]) {
              data.location = match[1].trim();
              data.fullAddress = data.location;
            }
          }
        }
        
        // If location mentions "Online" specifically, set accordingly
        if (data.location.toLowerCase() === 'online' || 
            document.body.textContent.toLowerCase().includes('(online)') ||
            document.body.textContent.toLowerCase().includes('happening online')) {
          data.location = 'Online';
          data.fullAddress = 'Virtual Event';
        }
        
        // If still no location found, default to "Online" for Devfolio events
        if (!data.location) {
          data.location = 'Online';
          data.fullAddress = 'Virtual Event';
        }
        
        // Extract prize information - commonly found in hackathon events
        data.prize = '';
        data.cashPrize = '';
        
        const prizeSelectors = [
          '.prize-info',
          '.cash-prize',
          '[data-testid="event-prize"]'
        ];
        
        for (const selector of prizeSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            data.prize = elements[0].textContent.trim();
            
            // Try to extract numeric prize value
            const prizeMatch = data.prize.match(/(₹|Rs\.?|INR)\s*([0-9,]+)/i);
            if (prizeMatch && prizeMatch[2]) {
              data.cashPrize = `₹${prizeMatch[2]}`;
            }
            break;
          }
        }
        
        // Look for prize information in text using various phrases
        if (!data.prize) {
          const prizePhrases = [
            'Lakh in rewards',
            'Lakh worth of prizes',
            'Lakhs in prizes',
            'Crore in prizes',
            'INR in rewards',
            'in cash prizes',
            'in prizes',
            'cash rewards',
            'worth of prizes',
            'prize pool'
          ];
          
          for (const phrase of prizePhrases) {
            const prizeText = findElementsByText(phrase);
            if (prizeText.length > 0) {
              const text = prizeText[0].textContent;
              
              // Try various regex patterns for different prize formats
              const patterns = [
                // "₹1.2 Lakh in rewards" format
                /([₹₨Rs.INR\s]*[0-9,.]+)\s+Lakh/i,
                // "₹1,20,000 in prizes" format
                /([₹₨Rs.INR\s]*[0-9,.]+)/i,
                // "prizes worth ₹1,00,000" format
                /prizes\s+worth\s+([₹₨Rs.INR\s]*[0-9,.]+)/i,
                // "prize pool of ₹1,00,000" format
                /prize\s+pool\s+of\s+([₹₨Rs.INR\s]*[0-9,.]+)/i
              ];
              
              for (const pattern of patterns) {
                const match = text.match(pattern);
                if (match && match[1]) {
                  // Clean up the matched string
                  let prizeValue = match[1].trim();
                  
                  // Remove any duplicate or mixed currency symbols
                  prizeValue = prizeValue.replace(/Rs\.|INR|₨/gi, '').trim();
                  if (prizeValue.startsWith('₹₹') || prizeValue.startsWith('₹ ₹')) {
                    prizeValue = prizeValue.replace(/^₹\s*₹/, '₹').trim();
                  } else if (!prizeValue.startsWith('₹')) {
                    prizeValue = `₹${prizeValue}`;
                  }
                  
                  // Clean up any duplicate spaces
                  prizeValue = prizeValue.replace(/\s+/g, ' ').trim();
                  
                  data.prize = prizeValue;
                  data.cashPrize = prizeValue;
                  
                  // If we found "Lakh" in the phrase, append it
                  if (phrase.includes('Lakh') && !prizeValue.includes('Lakh')) {
                    data.prize += ' Lakh';
                    data.cashPrize += ' Lakh';
                  }
                  
                  break;
                }
              }
              
              if (data.prize) {
                break;
              }
            }
          }
        }
        
        // Organizer extraction
        data.organizer = '';
        
        const organizerSelectors = [
          '.event-organizer',
          '.hackathon-organizer',
          '[data-testid="event-organizer"]'
        ];
        
        for (const selector of organizerSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            data.organizer = elements[0].textContent.trim();
            break;
          }
        }
        
        // If no organizer found, try to extract from page
        if (!data.organizer && data.title) {
          data.organizer = data.title.split('-')[0].trim();
        }
        
        // Extract team size information
        data.teamSize = '';
        
        // Try multiple different phrases for team size
        const teamSizePhrases = [
          'Team size',
          'Team members',
          'Team strength',
          'Members per team',
          'Participants per team'
        ];
        
        let foundTeamSize = false;
        for (const phrase of teamSizePhrases) {
          const teamSizeText = findElementsByText(phrase);
          if (teamSizeText.length > 0) {
            const container = teamSizeText[0].closest('div, section, li');
            if (container) {
              const text = container.textContent;
              // Try different patterns for team size (1-4, upto 4, max 4, etc.)
              const matchPatterns = [
                new RegExp(`${phrase}\\s*([0-9-]+)`, 'i'),
                new RegExp(`${phrase}\\s*:\\s*([0-9-]+)`, 'i'),
                new RegExp(`${phrase}\\s*of\\s*([0-9-]+)`, 'i'),
                new RegExp(`${phrase}\\s*up\\s*to\\s*([0-9-]+)`, 'i'),
                new RegExp(`${phrase}\\s*max\\s*([0-9-]+)`, 'i')
              ];
              
              for (const pattern of matchPatterns) {
                const match = text.match(pattern);
                if (match && match[1]) {
                  data.teamSize = match[1].trim();
                  foundTeamSize = true;
                  break;
                }
              }
              
              if (foundTeamSize) {
                break;
              }
            }
          }
        }
        
        // Also check for text like "Teams of 1-4"
        if (!foundTeamSize) {
          const teamsOfText = findElementsByText('Teams of');
          if (teamsOfText.length > 0) {
            const text = teamsOfText[0].textContent;
            const match = text.match(/Teams of\s*([0-9-]+)/i);
            if (match && match[1]) {
              data.teamSize = match[1].trim();
            }
          }
        }
        
        // Extract Code of Conduct
        data.codeOfConduct = '';
        
        const cocLinks = Array.from(document.querySelectorAll('a')).filter(a => 
          a.textContent.toLowerCase().includes('code of conduct')
        );
        
        if (cocLinks.length > 0) {
          data.codeOfConductUrl = cocLinks[0].href;
        }
        
        // Image extraction
        data.imageUrl = '';
        data.coverImageUrl = '';
        
        // Look for event banner/image
        const imageSelectors = [
          '.event-image img',
          '.event-banner img',
          '.hackathon-banner img',
          '.banner img',
          '[data-testid="event-image"] img'
        ];
        
        for (const selector of imageSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0 && elements[0].src) {
            data.imageUrl = elements[0].src;
            data.coverImageUrl = elements[0].src;
            break;
          }
        }
        
        // If no image found, look for any large image on the page
        if (!data.imageUrl) {
          const allImages = document.querySelectorAll('img');
          let largestArea = 0;
          let largestImg = null;
          
          for (const img of allImages) {
            if (img.width > 200 && img.height > 100) {
              const area = img.width * img.height;
              if (area > largestArea) {
                largestArea = area;
                largestImg = img;
              }
            }
          }
          
          if (largestImg && largestImg.src) {
            data.imageUrl = largestImg.src;
            data.coverImageUrl = largestImg.src;
          }
        }
        
        return data;
      });
      
      // Try to parse start date
      let startDate = null;
      if (eventData.startDateStr) {
        startDate = moment(eventData.startDateStr, [
          'MMM D, YYYY',
          'MMMM D, YYYY',
          'MMM DD, YYYY',
          'MMMM DD, YYYY',
          'D MMM YYYY',
          'DD MMM YYYY'
        ]);
        
        if (!startDate.isValid()) {
          startDate = null;
        }
      }
      
      // Try to parse end date
      let endDate = null;
      if (eventData.endDateStr) {
        // For formats like "Aug 31, 2025" or full date
        endDate = moment(eventData.endDateStr, [
          'MMM D, YYYY',
          'MMMM D, YYYY',
          'MMM DD, YYYY',
          'MMMM DD, YYYY',
          'D MMM YYYY',
          'DD MMM YYYY'
        ]);
        
        // For partial dates like "31" when the month and year are in the start date
        if (!endDate.isValid() && startDate && /^\d{1,2}$/.test(eventData.endDateStr.trim())) {
          const day = parseInt(eventData.endDateStr.trim(), 10);
          endDate = moment(startDate).date(day);
        }
        
        if (!endDate.isValid()) {
          endDate = null;
        }
      }
      
      // Log description length for debugging
      console.log(`Description extracted: ${eventData.description ? eventData.description.length : 0} characters`);
      if (eventData.description) {
        console.log(`Description preview: ${eventData.description.substring(0, 100)}...`);
      }
      
      // Create normalized event data
      const normalizedEvent = {
        title: sanitizeString(eventData.title) || 'Unknown',
        description: sanitizeString(eventData.description, 5000) || 'No description available',
        startDate: startDate ? startDate.toDate() : null,
        endDate: endDate ? endDate.toDate() : null,
        location: sanitizeString(eventData.location) || 'Unknown',
        fullAddress: sanitizeString(eventData.fullAddress) || '',
        organizer: sanitizeString(eventData.organizer) || 'Devfolio',
        imageUrl: eventData.imageUrl || '',
        coverImageUrl: eventData.coverImageUrl || eventData.imageUrl || '',
        url: this.url,
        price: eventData.price || 'Free',
        cashPrize: eventData.cashPrize || null,
        teamSize: eventData.teamSize || null,
        codeOfConductUrl: eventData.codeOfConductUrl || '',
        registrationType: 'Registration Required',
        source: 'devfolio.co',
        metadata,
        structuredData
      };
      
      return this.normalizeEventData(normalizedEvent, url);
    } catch (err) {
      console.error(`Error scraping Devfolio event: ${err.message}`);
      throw new Error(`Failed to scrape Devfolio event: ${err.message}`);
    } finally {
      await this.close();
    }
  }
}

module.exports = DevfolioScraper;
