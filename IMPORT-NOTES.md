# Import notes

## 1. Result

Khelbaadi register import

- Register rows: 537
- Report lines: 717
- IMPORTED: 541
- DUPLICATE: 17
- CONFLICT_ONLINE: 12
- CONFLICT_REGISTER: 20
- PAST: 73
- CLOSED: 11
- CANCELLED: 17
- BAD_DATE: 6
- BAD_TIME: 7
- UNKNOWN_PITCH: 5
- NEEDS_PHONE: 8
- Imported value: ₹6,80,300
- Paid before import: ₹2,32,200

## 2. Rows the desks must fix in the sheet

| Outcome | Rows |
| --- | --- |
| BAD_DATE | 381, 386, 399, 501, 517, 522 |
| BAD_TIME | 367, 424, 456, 470, 476, 489, 519 |
| UNKNOWN_PITCH | 383, 403, 425, 433, 478 |
| NEEDS_PHONE | 391, 429, 435, 449, 452, 454, 509, 518 |

## 3. Customers to call

These rows conflict with an existing booking. The booking reference shown keeps the slot. Staff should contact the register customer to explain the conflict and arrange an alternative. No full phone numbers are included.

### Website booking conflicts

| Row | Slot | Booking that keeps the slot |
| --- | --- | --- |
| 180 | VN-C2-2026-12-15-07 | KB-8WCUUQ |
| 236 | VN-C1-2026-12-17-17 | KB-NTTCSJ |
| 288 | VN-C2-2026-12-27-17 | KB-4QDDDW |
| 295 | RAU-F1-2026-12-15-17 | KB-38RM4G |
| 304 | RAU-F1-2026-12-26-17 | KB-QMTL4J |
| 334 | RAU-C1-2026-12-17-06 | KB-7ESE66 |
| 334 | RAU-C1-2026-12-24-06 | KB-FC79DP |
| 349 | RAU-C1-2026-12-27-21 | KB-97E7XX |
| 378 | RAU-C1-2026-12-28-21 | KB-F4JA79 |
| 389 | RAU-C1-2026-12-26-20 | KB-CTNFL6 |
| 415 | VN-C2-2026-12-22-21 | KB-DM9AHM |
| 427 | RAU-C1-2026-12-17-17 | KB-YF79LG |

### Register booking conflicts

| Row | Slot | Earlier booking that keeps the slot |
| --- | --- | --- |
| 20 | VN-C2-2026-12-25-13 | RG-0038-20261225-13 |
| 22 | VN-C1-2026-12-24-19 | RG-0036-20261224-19 |
| 118 | PL-F1-2026-12-29-07 | RG-0093-20261229-07 |
| 134 | VN-C2-2026-12-29-22 | RG-0115-20261229-22 |
| 172 | VN-C1-2027-01-01-21 | RG-0165-20270101-21 |
| 175 | PL-F1-2026-12-30-18 | RG-0130-20261230-18 |
| 216 | RAU-F1-2027-01-13-07 | RG-0057-20270113-07 |
| 242 | VN-C1-2027-01-10-07 | RG-0234-20270110-07 |
| 245 | VN-C1-2027-01-01-19 | RG-0250-20270101-19 |
| 292 | VN-C2-2027-01-13-17 | RG-0277-20270113-17 |
| 301 | VN-C2-2026-12-15-06 | RG-0180-20261215-06 |
| 330 | VN-C2-2027-01-05-17 | RG-0323-20270105-17 |
| 339 | VN-C2-2026-12-15-06 | RG-0180-20261215-06 |
| 384 | RAU-F1-2026-12-23-06 | RG-0216-20261223-06 |
| 408 | RAU-F1-2026-12-18-07 | RG-0216-20261218-07 |
| 418 | RAU-F1-2027-01-08-06 | RG-0216-20270108-06 |
| 477 | RAU-F1-2027-01-01-21 | RG-0373-20270101-21 |
| 485 | RAU-F1-2027-01-06-06 | RG-0216-20270106-06 |
| 500 | VN-C1-2026-12-28-15 | RG-0044-20261228-15 |
| 506 | RAU-C1-2026-12-30-21 | RG-0512-20261230-21 |

## 4. Three decisions

### Decision 1: Which booking keeps a disputed slot?

Rule 4.1 says rows are processed by entered_at, earliest first, with row_no breaking ties. Rule 4.3 says an existing website booking always wins over a different register customer. The importer follows this order, reporting CONFLICT_ONLINE or CONFLICT_REGISTER instead of creating a duplicate booking.

### Decision 2: How repeating bookings are expanded

Rule 3.6 says a repeat must include every listed weekday from the starting date through the till date, inclusive. The starting date does not have to be one of those weekdays. The importer expands the dates accordingly and reports each resulting slot separately. Repeating bookings are imported with zero paid_paise under rule 4.4.

### Decision 3: Which price and payment amount to store

Rule 3.8 says the old amount column is not reliable and must not be used. Each imported slot receives the winter tariff price through priceFor(). Under rule 3.7 and 4.4, recognised advances are allocated in slot order, full payments cover imported slots, and repeating bookings remain unpaid in the import.

## 5. One question for the owner

When a register customer loses a slot to an earlier booking, what should the desk do if the customer cannot be reached or refuses the alternative slot? Should the desk have authority to offer a refund, or must the case be escalated to the owner?
