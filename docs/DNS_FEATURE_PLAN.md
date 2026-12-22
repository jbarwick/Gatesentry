# DNS Feature Plan: One Name, Many Addresses

## Status: FROZEN for 2.0. Scheduled for 2.1.

Version 2.0 keeps one IPv4 and one IPv6 per DNS name. Do not implement the multi-address behavior below on the 2.0 line. That work starts in 2.1.

Documents for this repo live in `docs/`.

A DNS name answers with every address registered for it. Each address belongs to one MAC. Those MACs may be extra NICs on one computer, or they may be different computers. The name is the round-robin set. It is not a claim that there is only one machine.

How many servers GateSentry itself runs on is out of scope. A name such as `proxy.jvj28.com` is just another name in this set if someone registers more than one address for it.

## What the server does today

A name is treated as one device, and a device has one IPv4 and one IPv6.

- DDNS finds the device by hostname and replaces that single address (`applyDDNSAdd` in `application/dns/server/ddns.go`).
- `reclaimStolenNames` in `application/dns/discovery/store.go` keeps each hostname on one device and strips it from the others. The second computer, or the second NIC, stops publishing the name.
- Static custom records (`DNSCustomEntry`, `customHost`) store one IPv4 and one IPv6. A second row for the same domain overwrites the first.
- The query path already writes every record `LookupName` returns. The packet path can carry multiple A records. The stored data never has more than one.

An address stays a value, not an identity. MAC and hostname stay the identities. The missing piece is a name that is allowed to point at more than one of those addresses.

## What one query returns

Round-robin is the order of records inside a single response, not a series of queries that each return one address.

A query has one question: the name and type A (or AAAA). The Answer section of that response contains every current address for the name, one RR per address. `dig` prints that Answer section. One `dig` shows the full set. The next `dig` shows the same set, rotated, so a different address is first. Nothing is omitted to pick a winner.

`replyAuth` already copies the answer slice into `dns.Msg.Answer`. The work is to fill that slice with every address, then rotate a stable order by one on each query for that name and type. Tests inspect the Answer RRs the way `dig` does. They do not collapse the response to a single IP.

## Behavior

- Registering an address for a name adds it. A later registration from another MAC does not remove the first.
- The same MAC renewing replaces only its own address.
- One address still belongs to one device. A different computer stays a different device.
- Each address has one PTR back to that name. A PTR query is for one address, so its Answer is that one name. It is not the multi-address set.
- A dynamic address expires on its own last-seen time when that MAC stops renewing. The name and the other addresses stay. Static addresses stay until an operator removes them.
- Deleting one RR removes that address. Deleting the name removes the whole set.
- mDNS still must not fuse two device records because one advertisement put some other name on an address. That rule is about device identity. It must not be the thing that deletes DNS addresses.

## Work

- [ ] **Address set for a name.** Keep a set of `{name, address, mac, source, lastSeen}` beside the one-address device record. Static rows and DDNS both write it. `rebuildIndexes` emits one A or AAAA per member. `LookupName` already returns the slice.
- [ ] **DDNS** (`application/dns/server/ddns.go`). On add, record this MAC's address under the name. Do not replace the other members. On delete of one RR, remove that member. On delete of the name, remove the set. Still create or update the device for that MAC so the inventory shows each computer or NIC.
- [ ] **Stop dropping the other publishers.** `reclaimStolenNames` may still choose a primary device for the inventory label. It must not remove the other MACs from the DNS set for that name.
- [ ] **Expiry.** Drop a dynamic member whose last renewal is older than the name TTL. Leave the device if it has other reasons to exist.
- [ ] **Static records.** `application/types/dns.go`, `application/dns/server/custom.go`, and the custom-entry form (`ui/src/routes/dns/dns.svelte`, `ui/src/components/dnsArecords.svelte`). One name holds a list of addresses. Repeated rows append. Those rows are the static members of the same set.
- [ ] **Devices page.** A device still shows its own address. The DNS answer is the set for the name, so the page should show that several devices contribute to one name rather than one row pretending to be the only address.
- [ ] **Answer rotation.** Fill `dns.Msg.Answer` with every address, then rotate a stable order by one on each query for that name and type.
- [ ] **Tests.** Documentation ranges only (`192.0.2.0/24`, `2001:db8::/32`). Build the DNS response and read every A record in `Answer`, as `dig` does. Two MACs and two addresses produce two A records in one response. A second query for that name contains the same two addresses in rotated order. Renewing one MAC changes only that address. Deleting one RR leaves the other in the Answer. The two MACs remain two devices. An mDNS observation does not merge those devices. Two static rows for one name both appear in one Answer. A stale dynamic address drops out of the Answer without removing the other.

## Out of scope

Clustering GateSentry. Special handling for the host the process happens to run on. Advertising an address that no longer renews.
