/**
 * Event Scraper API Server
 */
const express = require('express');
const cors = require('cors');
const scraperFactory = require('./utils/scraperFactory');
const { isValidUrl } = require('./utils/utils');
const { close } = require('./utils/browser');
require('dotenv').config();

// Initialize Express app
const app = express();
app.use(express.json());
app.use(cors());

// Get port from environment or default
const port = process.env.PORT || 3001;

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'event-scraper',
    version: '1.0.0'
  });
});

// Main scraper endpoint
app.post('/scrape', async (req, res) => {
  const { url } = req.body;
  
  // Validate URL
  if (!url || !isValidUrl(url)) {
    return res.status(400).json({
      success: false,
      error: 'Invalid URL provided'
    });
  }
  
  console.log(`Scraping event from URL: ${url}`);
  
  try {
    // Get appropriate scraper for URL
    const scraper = scraperFactory.create(url);
    
    // Scrape the URL
    const eventData = await scraper.scrape(url);
    
    // Return the event data
    return res.json({
      success: true,
      data: eventData
    });
  } catch (err) {
    console.error('Error processing scrape request:', err);
    
    return res.status(500).json({
      success: false,
      error: err.message || 'An error occurred while scraping the event'
    });
  }
});

// Start the server
const server = app.listen(port, () => {
  console.log(`Event Scraper API running on port ${port}`);
});

// Handle graceful shutdown
const shutdownGracefully = async () => {
  console.log('Shutting down gracefully...');
  
  // Close any open browser instances
  await close();
  
  // Close server
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
  
  // Force close after timeout
  setTimeout(() => {
    console.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
};

// Listen for termination signals
process.on('SIGTERM', shutdownGracefully);
process.on('SIGINT', shutdownGracefully);

module.exports = app;
