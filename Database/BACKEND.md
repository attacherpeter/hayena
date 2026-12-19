# Backend integration

Use the Node.js MongoDB driver. The local development URI is in schema.cjs. Keep credentials out of source control. Only the backend talks to MongoDB. Pass a connected client into reportsService and reuse it across requests. Run the example from this directory after setup and seeding.

    const { MongoClient } = require('mongodb')
    const { uri, database } = require('./schema.cjs')
    const { reportsService } = require('./transactions.cjs')
    const client = new MongoClient(process.env.MONGODB_URI || uri)
    const service = reportsService(client, database)
    // At application startup
    await client.connect()
    // Inside a handler, after authentication and input validation
    const result = await service.review(authenticatedUser.id, reportId)
    // At application shutdown only
    await client.close()

This is an integration sketch. Use async functions in CommonJS. For a standalone read-only example run node demo.cjs. For a complete executable write example see test-transactions.cjs. Never use the caller's JSON to decide the actor ID or select an arbitrary service method. Authorize read requests separately. The sample pipelines are for teaching, not access control.

## Service contract

IDs can be BSON ObjectId values or 24-digit hexadecimal strings. Convert URL parameters before passing them to raw database queries. Field and collection names are case-sensitive. All operations return promises.

| Call | Who | Result |
| --- | --- | --- |
| submit(actorId, input) | Citizen | Submitted, first history entry, alerts to active admins |
| review(actorId, reportId) | Administrator | Submitted to Under Review |
| reject(actorId, reportId, reason) | Administrator | Under Review to Rejected with a nonempty reason |
| assign(actorId, reportId, teamId, priority) | Administrator | Under Review to Assigned with an active team and active member |
| start(actorId, reportId) | Assigned maintenance member | Assigned to In Progress |
| resolve(actorId, reportId, {note, proofPhotos}) | Assigned maintenance member | In Progress to Resolved with evidence |
| rate(actorId, reportId, score) | Owner | One integer 1-5 per resolution before expiry |
| reopen(actorId, reportId, note) | Owner | Resolved to In Progress before 168 hours. Team retained |
| closeExpired(reportId) | Server job only | Resolved to Closed at or after 168 hours |

Example submission body after checking the upload references and validating the category ID

    {
      title: 'Streetlight at park gate',
      description: 'Lamp does not switch on',
      categoryId: category._id,
      location: {type: 'Point', coordinates: [31.24, 30.04]},
      photos: [],
      isEmergency: false
    }

Use longitude then latitude. Pass private file references, up to five per list. The backend must check file size, file type and attachment access. Priority values are Low, Normal, High and Urgent. A change returns reportId, reportNumber, status, eventId and notificationCount. A rating returns eventId and rating. Dates use BSON Date. Rejection, resolution and reopening notes are stored on history events. No permanent report deletion is exposed.

## Integration checklist

- Obtain user IDs from the trusted session. Use separate registration and sign-in logic. Demo accounts have no usable passwords. Require an active admin for report intake.
- Use the same MongoClient for the session and all collections. Do not send external messages inside a retryable transaction. The transaction stores inbox entries only.
- Schedule the following on the backend, for example once a minute. Reopening and rating enforce the deadline even before the next scheduled run.

      const {closeDue} = require('./expiry.cjs')
      await closeDue(client, database)

- Suggested HTTP mapping: FORBIDDEN to 403, NOT_FOUND to 404, STATUS_CONFLICT and ALREADY_RATED to 409, WINDOW_EXPIRED to 410, invalid fields and MongoDB validation code 121 to 422. Log internal errors without credentials. Do not retry submissions blindly. Each new submit call generates a new report number.
- A single local member is for development. For shared hosting, supply a secure replica-set URI in the backend and provision its schema separately. The included setup and test commands always target the local instance. No Atlas account, HTTP server, user login or automatic job is provisioned.
