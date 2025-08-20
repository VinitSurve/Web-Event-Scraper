/**
 * Test script for event scrapers
 */
const scraperFactory = require('./utils/scraperFactory');
const { close } = require('./utils/browser');
require('dotenv').config();

// Array of test URLs
const testUrls = [
  // Add some test URLs here for each platform
  'https://www.meetup.com/gdg-cloud-london/events/296243291/', // Meetup
  'https://www.eventbrite.com/e/devfest-india-2023-tickets-734775163877', // Eventbrite
  'https://lu.ma/techrecruiter-march', // Lu.ma
  'https://lu.ma/onlydevs', // Lu.ma - OnlyDevs event
  'https://mumbaihacks25-round1.devfolio.co/', // Devfolio
  'https://kiro.devpost.com/', // Devpost
  'https://www.ibm.com/events/reg/flow/ibm/qnacqemb/landing/page/landing', // IBM Event
  // Add your own test URLs here
];

/**
 * Test scraper for a single URL
 * @param {string} url - URL to test
 */
async function testUrl(url) {
  console.log(`\n====================================`);
  console.log(`Testing URL: ${url}`);
  console.log(`====================================`);
  
  try {
    const startTime = Date.now();
    
    // Get appropriate scraper for URL
    const scraper = scraperFactory.create(url);
    console.log(`Using scraper: ${scraper.constructor.name}`);
    
    // Scrape the URL
    const eventData = await scraper.scrape(url);
    
    const duration = Date.now() - startTime;
    
    // Print results
    console.log('✅ Scraping successful!');
    console.log(`Duration: ${duration}ms`);
    console.log('\nEvent Details:');
    console.log('==============');
    console.log(`Title: ${eventData.title}`);
    console.log(`Date: ${eventData.startDate ? new Date(eventData.startDate).toLocaleString() : 'Unknown'}`);
    console.log(`End Date: ${eventData.endDate ? new Date(eventData.endDate).toLocaleString() : 'Unknown'}`);
    console.log(`Location: ${eventData.location || 'Unknown'}`);
    console.log(`Full Address: ${eventData.fullAddress || 'Unknown'}`);
    
    if (eventData.latitude && eventData.longitude) {
      console.log(`Coordinates: ${eventData.latitude}, ${eventData.longitude}`);
    }
    
    console.log(`Organizer: ${eventData.organizer || 'Unknown'}`);
    console.log(`Platform: ${eventData.platform}`);
    console.log(`Category: ${eventData.category}`);
    
    if (eventData.featuredIn && eventData.featuredIn.length > 0) {
      console.log(`Featured In: ${eventData.featuredIn.join(', ')}`);
    }
    
    console.log(`Registration Type: ${eventData.registrationType || 'Unknown'}`);
    console.log(`Price: ${eventData.price || 'Unknown'}`);
    
    // Display cash prize information for hackathons
    if (eventData.cashPrize) {
      console.log(`Cash Prize: ${eventData.cashPrize}`);
    }
    
    console.log(`Attendee Count: ${eventData.attendeeCount || 'Unknown'}`);
    
    // Display waitlist information if available
    if (eventData.waitlistCount) {
      console.log(`Waitlist Count: ${eventData.waitlistCount}`);
    }
    if (eventData.attendeeStatus) {
      console.log(`Attendee Status: ${eventData.attendeeStatus}`);
    }
    
    console.log(`Tags: ${eventData.tags.join(', ') || 'None'}`);
    console.log(`Description: ${eventData.description ? (eventData.description.substring(0, 100) + '...') : 'None'}`);
    
    // Show agenda if available
    if (eventData.agenda) {
      console.log(`\nAgenda: ${eventData.agenda.substring(0, 150)}...`);
    }
    
    // Show cash prize if available (for hackathons)
    if (eventData.cashPrize) {
      console.log(`Cash Prize: ${eventData.cashPrize}`);
    }
    
    // Image information
    console.log('\nImage Information:');
    console.log(`Cover Image: ${eventData.coverImageUrl || 'None'}`);
    console.log(`Event Image: ${eventData.imageUrl || 'None'}`);
    
    // Always show raw data for debugging
    console.log('\nRaw Data:');
    console.log(`Raw Title: ${eventData.title}`);
    console.log(`Raw Start Date: ${eventData.startDate}`);
    console.log(`Raw End Date: ${eventData.endDate}`);
    console.log(`Raw Location: ${eventData.location}`);
    console.log(`Raw Full Address: ${eventData.fullAddress}`);
    console.log(`Raw Organizer: ${eventData.organizer}`);
    console.log(`Raw Registration: ${eventData.registrationType || 'None'}`);
    console.log(`Raw Price: ${eventData.price || 'None'}`);
    console.log(`Raw Attendee Count: ${eventData.attendeeCount || 'None'}`);
    console.log(`Raw Waitlist Count: ${eventData.waitlistCount || 'None'}`);
    console.log(`Raw Attendee Status: ${eventData.attendeeStatus || 'None'}`);
    
    // Show full data in debug mode
    if (process.env.DEBUG === 'true') {
      console.log('\nFull Event Data:');
      console.log(JSON.stringify(eventData, null, 2));
    }
    
    return true;
  } catch (err) {
    console.error(`❌ Error scraping ${url}:`, err.message);
    return false;
  }
}

/**
 * Run tests on all URLs
 */
async function runTests() {
  console.log('Starting Event Scraper Tests');
  console.log('===========================\n');
  
  let successCount = 0;
  let failCount = 0;
  
  // Get URLs from command line if provided
  const cmdUrls = process.argv.slice(2);
  const urlsToTest = cmdUrls.length > 0 ? cmdUrls : testUrls;
  
  // Test each URL
  for (const url of urlsToTest) {
    const success = await testUrl(url);
    if (success) {
      successCount++;
    } else {
      failCount++;
    }
  }
  
  // Print summary
  console.log('\n===========================');
  console.log('Test Summary:');
  console.log(`✅ Success: ${successCount}`);
  console.log(`❌ Failed: ${failCount}`);
  console.log(`Total: ${urlsToTest.length}`);
  console.log('===========================');
  
  // Close browser
  await close();
  
  // Exit with appropriate code
  process.exit(failCount > 0 ? 1 : 0);
}

// Run tests
runTests().catch(err => {
  console.error('Error running tests:', err);
  process.exit(1);
});
