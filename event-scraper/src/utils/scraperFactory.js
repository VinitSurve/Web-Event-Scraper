/**
 * Scraper factory to return the appropriate scraper for a given URL
 */
const MeetupScraper = require('../scrapers/meetup');
const EventbriteScraper = require('../scrapers/eventbrite');
const LumaScraper = require('../scrapers/lu.ma');
// Import the BevyScraper class explicitly
const BevyScraper = require('../scrapers/bevy');
const Hack2SkillScraper = require('../scrapers/hack2skill');
const GDGScraper = require('../scrapers/gdg');
const UnstopScraper = require('../scrapers/unstop');
const DevfolioScraper = require('../scrapers/devfolio');
const DevpostScraper = require('../scrapers/devpost');
const IBMScraper = require('../scrapers/ibm');
const GenericScraper = require('../scrapers/generic');

class ScraperFactory {
  /**
   * Create a scraper instance based on the URL
   * @param {string} url - Event URL to scrape
   * @returns {BaseScraper} - Appropriate scraper instance
   */
  create(url) {
    try {
      const urlObj = new URL(url);
      const hostname = urlObj.hostname.toLowerCase();
      const pathname = urlObj.pathname.toLowerCase();

      // Determine which scraper to use based on URL hostname
      if (hostname.includes('meetup.com') || hostname.includes('meetu.ps')) {
        return new MeetupScraper();
      } else if (hostname.includes('eventbrite.com') || hostname.includes('eventbrite.')) {
        return new EventbriteScraper();
      } else if (hostname.includes('lu.ma') || hostname.includes('luma.com')) {
        return new LumaScraper();
      } else if (hostname.includes('bevy.com')) {
        console.log('BevyScraper type:', typeof BevyScraper);
        // Check if it's a constructor and instantiate safely
        if (typeof BevyScraper === 'function') {
          return new BevyScraper();
        } else {
          console.error('BevyScraper is not a function. Falling back to GenericScraper');
          return new GenericScraper();
        }
      } else if (hostname.includes('gdg.community.dev')) {
        return new GDGScraper();
      } else if (hostname.includes('hack2skill.com')) {
        return new Hack2SkillScraper();
      } else if (hostname.includes('unstop.com')) {
        return new UnstopScraper();
      } else if (hostname.includes('devfolio.co')) {
        return new DevfolioScraper();
      } else if (hostname.includes('devpost.com')) {
        return new DevpostScraper();
      } else if (hostname.includes('ibm.com')) {
        return new IBMScraper();
      } else {
        // Default to generic scraper for unsupported platforms
        return new GenericScraper();
      }
    } catch (err) {
      console.error('Error creating scraper:', err.message);
      // Return generic scraper as fallback
      return new GenericScraper();
    }
  }
}

module.exports = new ScraperFactory();
