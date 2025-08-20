# Event Scraper

A universal event scraper API for the "मुंबई Event Techies" community. This tool can extract event details from various event platforms like Meetup, Eventbrite, Lu.ma, and more.

## Features

- **Universal Scraping**: Extract event details from any public event URL
- **Multiple Platform Support**: Dedicated scrapers for Meetup, Eventbrite, and Lu.ma
- **Generic Fallback**: Handles unsupported platforms with common selectors
- **Normalized Output**: Consistent JSON format regardless of source
- **REST API**: Simple endpoint for integration with other services
- **Robust Error Handling**: Graceful handling of invalid URLs and scraping failures
- **Configurable**: Easy customization via environment variables

## Supported Platforms

- [Meetup](https://www.meetup.com/)
- [Eventbrite](https://www.eventbrite.com/)
- [Lu.ma](https://lu.ma/)
- Generic support for other event platforms

## Installation

### Prerequisites

- Node.js (v14 or higher)
- npm or yarn

### Setup

1. Clone the repository:

```bash
git clone <repository-url>
cd event-scraper
```

2. Install dependencies:

```bash
npm install
```

3. Configure environment variables:

Copy the sample .env file and adjust as needed:

```bash
cp .env.example .env
```

## Configuration (.env)

```
PORT=3001               # API server port
HEADLESS=true           # Run browser in headless mode
ROTATE_USER_AGENTS=true # Use random user agents for requests
NAVIGATION_TIMEOUT=30000 # Timeout for page navigation (ms)
DEBUG=false             # Enable verbose logging
```

## Usage

### Start the API Server

```bash
npm start
```

For development with auto-reload:

```bash
npm run dev
```

### API Endpoints

#### Health Check

```
GET /health
```

Response:
```json
{
  "status": "ok",
  "timestamp": "2023-11-12T12:00:00.000Z",
  "service": "event-scraper",
  "version": "1.0.0"
}
```

#### Scrape Event

```
POST /scrape
Content-Type: application/json

{
  "url": "https://www.example.com/event-url"
}
```

Response:
```json
{
  "success": true,
  "data": {
    "title": "Event Title",
    "description": "Event description...",
    "startDate": "2023-12-01T18:00:00.000Z",
    "endDate": "2023-12-01T21:00:00.000Z",
    "location": "Event Venue, City",
    "organizer": "Event Host",
    "imageUrl": "https://example.com/image.jpg",
    "url": "https://www.example.com/event-url",
    "price": "Free",
    "attendeeCount": 42,
    "category": "Technology",
    "platform": "Meetup",
    "tags": ["javascript", "react", "web3"]
  }
}
```

### Run Tests

Test with predefined URLs:

```bash
npm test
```

Test with specific URLs:

```bash
node src/test.js https://www.meetup.com/example/events/123456789/
```

## Project Structure

```
.
├── src/
│   ├── utils/
│   │   ├── utils.js          # Helper functions
│   │   ├── browser.js        # Puppeteer browser management
│   │   └── scraperFactory.js # Factory to create scrapers
│   ├── scrapers/
│   │   ├── base.js           # BaseScraper class
│   │   ├── meetup.js         # MeetupScraper implementation
│   │   ├── eventbrite.js     # EventbriteScraper implementation
│   │   ├── lu.ma.js          # LumaScraper implementation
│   │   └── generic.js        # GenericScraper for fallback
│   ├── index.js              # Express API server
│   └── test.js               # Test script
├── .env                      # Environment configuration
└── package.json              # Dependencies and scripts
```

## Error Handling

The scraper implements comprehensive error handling:

- URL validation
- Navigation timeouts
- Missing elements
- Parse failures

All errors are logged and properly reported in the API response.

## Contributing

Contributions are welcome! To add support for a new event platform:

1. Create a new scraper class in `src/scrapers/` extending `BaseScraper`
2. Implement the `scrape()` method with platform-specific selectors
3. Add the platform to `scraperFactory.js`
4. Add tests for the new platform

## License

MIT

---

Created by मुंबई Event Techies community
