import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp, ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, Check, ChevronDown,
  CircleHelp, Clock3, Compass, Dumbbell, GraduationCap, HeartPulse, Home, MapPin,
  Menu, MessageCircle, Search, Send, Settings2, ShieldCheck, SlidersHorizontal,
  Sparkles, Star, Wrench, X
} from "lucide-react";
import L from "leaflet";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { bookingStatuses, categories, demoBookings, providers, rankProviders, searchProviders } from "./data.js";

const iconByName = { Home, Sparkles, GraduationCap, Wrench, HeartPulse, Dumbbell };
const categoryById = Object.fromEntries(categories.map((category) => [category.id, category]));

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

function formatDate(value) {
  if (!value) return "Choose a date";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function markerIcon(provider, selected) {
  return L.divIcon({
    className: "map-marker-wrap",
    html: `<span class="map-marker ${provider.color}${selected ? " is-selected" : ""}"><span>${provider.initials}</span></span>`,
    iconSize: [42, 48],
    iconAnchor: [21, 44]
  });
}

function MapFocus({ provider }) {
  const map = useMap();
  useEffect(() => {
    if (provider) map.flyTo(provider.position, 14, { duration: 0.5 });
  }, [map, provider?.id]);
  return null;
}

function ProviderMap({ visibleProviders, selectedProvider, onSelect }) {
  return (
    <div className="map-frame">
      <MapContainer center={[12.9716, 77.5946]} zoom={13} scrollWheelZoom className="leaflet-map">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapFocus provider={selectedProvider} />
        {visibleProviders.map((provider) => (
          <Marker
            key={provider.id}
            position={provider.position}
            icon={markerIcon(provider, provider.id === selectedProvider?.id)}
            eventHandlers={{ click: () => onSelect(provider) }}
          >
            <Popup>
              <strong>{provider.name}</strong><br />
              {provider.service} · Demo listing
            </Popup>
          </Marker>
        ))}
        <Circle
          center={[12.9716, 77.5946]}
          radius={2200}
          pathOptions={{ color: "#8385f6", fillColor: "#a7a8ff", fillOpacity: 0.07, weight: 1 }}
        />
      </MapContainer>
      <div className="map-demo-note"><span className="demo-dot" />Illustrative area · all provider pins are sample data</div>
      <button className="map-location-button" type="button" title="Map is illustrative, not your current location"><MapPin size={16} /> Sample area</button>
    </div>
  );
}

function ProviderCard({ provider, onBook, onSelect, compact = false }) {
  const category = categoryById[provider.category];
  const Icon = iconByName[category.icon];
  return (
    <article className={`provider-card${compact ? " provider-card-compact" : ""}`}>
      <button className={`provider-avatar ${provider.color}`} type="button" onClick={() => onSelect?.(provider)} aria-label={`Select ${provider.name}`}>
        {provider.initials}
        <span className="avatar-icon"><Icon size={13} /></span>
      </button>
      <div className="provider-content">
        <div className="provider-heading">
          <div>
            <h3>{provider.name}</h3>
            <p>{provider.service}</p>
          </div>
          <span className="provider-rating"><Star size={13} fill="currentColor" /> {provider.rating.toFixed(1)}</span>
        </div>
        {!compact && <p className="provider-description">{provider.description}</p>}
        <div className="provider-meta">
          <span><MapPin size={13} /> {provider.distance.toFixed(1)} km</span>
          <span><Clock3 size={13} /> ~{provider.eta} min*</span>
          <span>{money(provider.price)}*</span>
        </div>
        <div className="provider-actions">
          <span className={provider.available ? "available-label" : "unavailable-label"}>
            <span className="availability-dot" />{provider.available ? "Demo availability" : "Not available in demo"}
          </span>
          <button className="button button-small button-primary" type="button" onClick={() => onBook(provider)} disabled={!provider.available}>
            Book demo <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}

function App() {
  const [page, setPage] = useState("home");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [sortMode, setSortMode] = useState("recommended");
  const [mapFilters, setMapFilters] = useState({ available: false, rating: false, price: false, distance: false });
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantInput, setAssistantInput] = useState("");
  const [assistantMessages, setAssistantMessages] = useState([
    { role: "assistant", text: "Hey there! Tell me what you’re looking for and I’ll point you in the right direction. This demo assistant uses local rules, not a live AI service." }
  ]);
  const [booking, setBooking] = useState(null);
  const [bookingStep, setBookingStep] = useState(0);
  const [bookingData, setBookingData] = useState({ requirement: "", date: "", slot: "", address: "", notes: "" });
  const [bookings, setBookings] = useState(demoBookings);
  const [trackingBooking, setTrackingBooking] = useState(null);
  const [notice, setNotice] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const visibleProviders = useMemo(() => {
    let result = providers.filter((provider) => categoryFilter === "all" || provider.category === categoryFilter);
    result = searchProviders(result, searchQuery);
    if (mapFilters.available) result = result.filter((provider) => provider.available);
    if (mapFilters.rating) result = result.filter((provider) => provider.rating >= 4.8);
    if (mapFilters.price) result = result.filter((provider) => provider.price <= 699);
    if (mapFilters.distance) result = result.filter((provider) => provider.distance <= 3);
    if (sortMode === "price") return [...result].sort((a, b) => a.price - b.price);
    if (sortMode === "rating") return [...result].sort((a, b) => b.rating - a.rating);
    if (sortMode === "distance") return [...result].sort((a, b) => a.distance - b.distance);
    return rankProviders(result, searchQuery);
  }, [categoryFilter, searchQuery, mapFilters, sortMode]);

  const allRecommended = useMemo(() => rankProviders(providers, searchQuery).slice(0, 3), [searchQuery]);

  function navigate(destination) {
    setPage(destination);
    setMenuOpen(false);
    setNotice("");
    if (destination !== "booking") setBooking(null);
    if (destination !== "tracking") setTrackingBooking(null);
  }

  function beginBooking(provider) {
    setBooking(provider);
    setBookingStep(0);
    setBookingData({ requirement: "", date: "", slot: "", address: "", notes: "" });
    setPage("booking");
    setNotice("");
  }

  function sortForSearch(query) {
    const normalized = query.toLowerCase();
    if (/\b(cheap|afford|budget|price|cost)\w*\b/.test(normalized)) {
      setSortMode("price");
    } else if (/\b(near|nearby|closest|distance)\b/.test(normalized)) {
      setSortMode("distance");
    } else if (/\b(rating|rated|best)\b/.test(normalized)) {
      setSortMode("rating");
    } else {
      setSortMode("recommended");
    }
  }

  function sendAssistant(event) {
    event.preventDefault();
    const text = assistantInput.trim();
    if (!text) return;
    const normalized = text.toLowerCase();
    const matchedCategory = categories.find((category) => normalized.includes(category.id) || normalized.includes(category.label.split(" ")[0].toLowerCase()));
    let response;
    sortForSearch(text);
    if (matchedCategory) {
      setCategoryFilter(matchedCategory.id);
      setSearchQuery("");
      response = `I’ve filtered the demo listings to ${matchedCategory.label.toLowerCase()}. Browse the sample providers, then choose one to try the booking flow.`;
    } else {
      setSearchQuery(text);
      setCategoryFilter("all");
      if (/\b(cheap|afford|budget|price|cost)\w*\b/.test(normalized)) {
        response = "I’ve searched the sample listings and sorted them by illustrative starting price. These aren't quotes or confirmed rates.";
      } else if (/\b(near|nearby|closest|distance)\b/.test(normalized)) {
        response = "I’ve searched the sample listings and sorted them by illustrative distance. The map pins are not actual provider locations.";
      } else {
        response = "I’ve searched the sample listings for matching services. Their details are illustrative and do not represent real offers.";
      }
    }
    setPage("map");
    setAssistantMessages((messages) => [...messages, { role: "user", text }, { role: "assistant", text: response }]);
    setAssistantInput("");
  }

  function updateBookingData(field, value) {
    setBookingData((current) => ({ ...current, [field]: value }));
  }

  function continueBooking() {
    if (bookingStep === 1 && bookingData.requirement.trim().length < 5) {
      setNotice("Please describe what you need in at least 5 characters.");
      return;
    }
    if (bookingStep === 3 && (!bookingData.date || !bookingData.slot)) {
      setNotice("Choose a demo date and time window to continue.");
      return;
    }
    if (bookingStep === 4 && bookingData.address.trim().length < 6) {
      setNotice("Enter a service address to continue.");
      return;
    }
    setNotice("");
    setBookingStep((step) => Math.min(6, step + 1));
  }

  function confirmDemoBooking() {
    const id = `SE-DEMO-${Math.floor(1000 + Math.random() * 9000)}`;
    const newBooking = {
      id,
      providerId: booking.id,
      status: "Booking confirmed",
      date: bookingData.date,
      slot: bookingData.slot,
      address: bookingData.address,
      updated: "Created locally in this demo",
      demo: true,
      requirement: bookingData.requirement,
      notes: bookingData.notes
    };
    setBookings((current) => [newBooking, ...current]);
    setBookingStep(7);
    setNotice("");
  }

  function openTracking(item) {
    setTrackingBooking(item);
    setPage("tracking");
  }

  function submitFeedback(itemId, rating) {
    setBookings((current) => current.map((item) => item.id === itemId ? { ...item, rating } : item));
    setNotice("Thanks! Your rating was saved in this demo session only.");
  }

  const navItems = [
    ["home", "Home", Home],
    ["map", "Explore map", Compass],
    ["booking", "Book service", CalendarDays],
    ["tracking", "Track booking", MapPin],
    ["bookings", "My bookings", Clock3]
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" type="button" onClick={() => navigate("home")} aria-label="ServiceEase home">
          <span className="brand-mark"><Sparkles size={19} /></span>
          <span>service<span>ease</span></span>
        </button>
        <button className="mobile-menu-button" type="button" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? "Close navigation" : "Open navigation"}>
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav className={`main-nav${menuOpen ? " nav-open" : ""}`} aria-label="Main navigation">
          {navItems.map(([id, label, Icon]) => (
            <button key={id} className={page === id || (id === "booking" && page === "booking") ? "nav-link active" : "nav-link"} type="button" onClick={() => navigate(id)}>
              <Icon size={16} />{label}
            </button>
          ))}
        </nav>
        <button className="profile-button" type="button" onClick={() => navigate("profile")} aria-label="Open profile">
          <span className="profile-avatar">M</span><span className="profile-name">My profile</span><ChevronDown size={15} />
        </button>
      </header>

      <main className="main-content">
        <div className="demo-banner"><span className="demo-dot" />DEMO EXPERIENCE <span>Sample listings, prices, availability and tracking are simulated. No real bookings are made.</span></div>

        {page === "home" && (
          <>
            <section className="welcome-section">
              <div className="welcome-copy">
                <span className="eyebrow"><span className="eyebrow-icon"><Sparkles size={14} /></span>YOUR EVERYDAY, MADE EASIER</span>
                <h1>Good services.<br /><span>Better days.</span></h1>
                <p>Discover help for all the little (and big) things that make life run.</p>
                <form className="search-bar" onSubmit={(event) => { event.preventDefault(); setCategoryFilter("all"); sortForSearch(searchQuery); navigate("map"); }}>
                  <Search size={19} />
                  <input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="What can we help you with?" aria-label="Search services" />
                  <button className="button button-primary" type="submit">Find a service <ArrowRight size={15} /></button>
                </form>
                <div className="search-suggestions">
                  <span>Try:</span>
                  {["Home cleaning", "AC repair", "Personal training"].map((suggestion) => (
                    <button key={suggestion} type="button" onClick={() => { setSearchQuery(suggestion); setCategoryFilter("all"); sortForSearch(suggestion); navigate("map"); }}>{suggestion}</button>
                  ))}
                </div>
              </div>
              <div className="welcome-art" aria-label="Decorative service discovery illustration">
                <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
                <div className="art-center"><Sparkles size={37} /></div>
                <div className="art-tile tile-home"><Home size={21} /></div>
                <div className="art-tile tile-tools"><Wrench size={21} /></div>
                <div className="art-tile tile-heart"><HeartPulse size={21} /></div>
                <div className="art-tile tile-learn"><GraduationCap size={21} /></div>
                <div className="art-caption">A little help,<br />right when you need it.</div>
              </div>
            </section>

            <section className="section-block">
              <div className="section-heading">
                <div><span className="eyebrow">FIND YOUR FIT</span><h2>What are you looking for?</h2><p>Pick a category to explore sample providers.</p></div>
                <button className="text-button" type="button" onClick={() => { setCategoryFilter("all"); navigate("map"); }}>Explore all <ArrowRight size={15} /></button>
              </div>
              <div className="category-grid">
                {categories.map((category) => {
                  const Icon = iconByName[category.icon];
                  return (
                    <button className={`category-card ${category.tint}`} key={category.id} type="button" onClick={() => { setCategoryFilter(category.id); navigate("map"); }}>
                      <span className="category-icon"><Icon size={21} /></span><span className="category-name">{category.label}</span><ArrowRight className="category-arrow" size={16} />
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="section-block recommendation-section">
              <div className="section-heading">
                <div><span className="eyebrow">A GOOD PLACE TO START</span><h2>Picked for exploring</h2><p>Rule-based demo suggestions · not personalized AI recommendations.</p></div>
                <button className="text-button" type="button" onClick={() => navigate("map")}>See all providers <ArrowRight size={15} /></button>
              </div>
              <div className="provider-grid">
                {allRecommended.map((provider) => <ProviderCard key={provider.id} provider={provider} onBook={beginBooking} />)}
              </div>
              <p className="fine-print">*All prices, ratings, review counts, travel distances and availability shown are fictional demo data, not offers or service commitments.</p>
            </section>

            <section className="assistant-prompt">
              <div className="assistant-prompt-icon"><MessageCircle size={22} /></div>
              <div><strong>Not sure where to start?</strong><p>Tell the demo assistant what you need and explore a suggestion.</p></div>
              <button className="button button-secondary" type="button" onClick={() => setAssistantOpen(true)}>Ask the assistant <Sparkles size={15} /></button>
            </section>
          </>
        )}

        {page === "map" && (
          <section className="map-explore-page">
            <div className="page-heading"><div><span className="eyebrow">DISCOVER YOUR OPTIONS</span><h1>Explore the map</h1><p>Find a sample provider to try the booking journey.</p></div><span className="demo-pill"><span className="demo-dot" />Demo provider data</span></div>
            <div className="explore-search">
              <Search size={18} /><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search services or categories" aria-label="Search providers" />
              <button className="button button-primary" type="button" onClick={() => setSearchQuery("")}><X size={15} /> Clear</button>
            </div>
            <div className="map-category-tabs">
              <button type="button" className={categoryFilter === "all" ? "category-tab active" : "category-tab"} onClick={() => setCategoryFilter("all")}>All services</button>
              {categories.map((category) => <button type="button" key={category.id} className={categoryFilter === category.id ? "category-tab active" : "category-tab"} onClick={() => setCategoryFilter(category.id)}>{category.label}</button>)}
            </div>
            <div className="explore-layout">
              <div className="provider-results">
                <div className="results-toolbar">
                  <strong>{visibleProviders.length} sample {visibleProviders.length === 1 ? "provider" : "providers"}</strong>
                  <label className="sort-control"><ArrowDownUp size={14} /><span>Sort</span><select value={sortMode} onChange={(event) => setSortMode(event.target.value)} aria-label="Sort providers"><option value="recommended">Recommended</option><option value="price">Price: low to high</option><option value="rating">Top rated</option><option value="distance">Nearest</option></select></label>
                </div>
                <div className="filter-chips">
                  {[
                    ["available", "Available demo slots"],
                    ["rating", "Rating 4.8+"],
                    ["price", "Under ₹700"],
                    ["distance", "Within 3 km"]
                  ].map(([key, label]) => (
                    <button className={mapFilters[key] ? "filter-chip selected" : "filter-chip"} type="button" key={key} onClick={() => setMapFilters((current) => ({ ...current, [key]: !current[key] }))}>
                      <SlidersHorizontal size={13} />{label}
                    </button>
                  ))}
                </div>
                <div className="provider-list">
                  {visibleProviders.length ? visibleProviders.map((provider) => (
                    <div className={selectedProvider?.id === provider.id ? "map-provider-selected" : ""} key={provider.id}>
                      <ProviderCard provider={provider} compact onBook={beginBooking} onSelect={setSelectedProvider} />
                    </div>
                  )) : <div className="empty-state"><Search size={25} /><h3>No sample listings match</h3><p>Try another category or clear a filter.</p><button className="text-button" type="button" onClick={() => { setCategoryFilter("all"); setSearchQuery(""); setMapFilters({ available: false, rating: false, price: false, distance: false }); }}>Clear filters <ArrowRight size={15} /></button></div>}
                </div>
              </div>
              <div className="map-side"><ProviderMap visibleProviders={visibleProviders} selectedProvider={selectedProvider} onSelect={setSelectedProvider} /></div>
            </div>
            <p className="fine-print map-footnote">Map tiles © OpenStreetMap contributors. Provider markers, price, rating, distance, availability and travel-time estimates are illustrative demo data. No real provider locations are shown.</p>
          </section>
        )}

        {page === "booking" && (
          <section className="booking-page">
            {!booking ? (
              <div className="empty-state booking-empty"><CalendarDays size={32} /><h2>Choose a service to get started</h2><p>Select one of the illustrative listings to try the step-by-step booking demo.</p><button className="button button-primary" type="button" onClick={() => navigate("map")}>Explore sample services <ArrowRight size={15} /></button></div>
            ) : bookingStep < 7 ? (
              <>
                <button className="back-link" type="button" onClick={() => navigate("map")}><ArrowLeft size={15} /> Back to explore</button>
                <div className="booking-title"><span className="eyebrow">DEMO BOOKING FLOW</span><h1>Book a service</h1><p>Try the steps with sample provider details. Nothing is sent to a service provider.</p></div>
                <div className="booking-layout">
                  <div className="booking-form-panel">
                    <div className="stepper" aria-label={`Step ${bookingStep + 1} of 6`}>
                      {["Service", "Details", "Provider", "Schedule", "Address", "Review"].map((label, index) => (
                        <button key={label} className={`stepper-step${bookingStep === index ? " current" : ""}${bookingStep > index ? " done" : ""}`} type="button" onClick={() => index < bookingStep && setBookingStep(index)}>
                          <span className="step-number">{bookingStep > index ? <Check size={13} /> : index + 1}</span><span>{label}</span>
                        </button>
                      ))}
                    </div>
                    {bookingStep === 0 && (
                      <div className="wizard-content"><span className="step-kicker">STEP 1 OF 6</span><h2>Your selected service</h2><p>Review the sample listing before continuing.</p><ProviderCard provider={booking} compact onBook={() => {}} /><div className="demo-inline"><BadgeCheck size={16} />Sample provider · illustrative information only</div></div>
                    )}
                    {bookingStep === 1 && (
                      <div className="wizard-content"><span className="step-kicker">STEP 2 OF 6</span><h2>What do you need?</h2><p>Describe your requirement so you can review it in the demo.</p><label className="field-label" htmlFor="requirement">Tell us a little more</label><textarea id="requirement" className="form-control" rows="4" maxLength="500" value={bookingData.requirement} onChange={(event) => updateBookingData("requirement", event.target.value)} placeholder={`Describe your ${booking.service.toLowerCase()} requirement…`} /><div className="character-count">{bookingData.requirement.length}/500</div><label className="field-label" htmlFor="extra-notes">Additional details <span>(optional)</span></label><textarea id="extra-notes" className="form-control" rows="2" maxLength="300" value={bookingData.notes} onChange={(event) => updateBookingData("notes", event.target.value)} placeholder="Anything else to add?" /></div>
                    )}
                    {bookingStep === 2 && (
                      <div className="wizard-content"><span className="step-kicker">STEP 3 OF 6</span><h2>Select a provider</h2><p>Only illustrative providers are available in this frontend demo.</p><div className="provider-list">{providers.filter((item) => item.category === booking.category && item.available).map((item) => (
                        <button className={`provider-choice${item.id === booking.id ? " chosen" : ""}`} key={item.id} type="button" onClick={() => setBooking(item)}><span className={`choice-avatar ${item.color}`}>{item.initials}</span><span className="choice-copy"><strong>{item.name}</strong><small>{item.service} · <Star size={12} fill="currentColor" /> {item.rating}</small></span><span className="choice-price">{money(item.price)}*</span>{item.id === booking.id && <Check className="choice-check" size={17} />}</button>
                      ))}</div></div>
                    )}
                    {bookingStep === 3 && (
                      <div className="wizard-content"><span className="step-kicker">STEP 4 OF 6</span><h2>Choose a time</h2><p>Sample time windows for demonstrating the booking form. No live availability is checked.</p><label className="field-label" htmlFor="booking-date">Preferred date</label><input id="booking-date" className="form-control" type="date" min={new Date().toISOString().slice(0, 10)} value={bookingData.date} onChange={(event) => updateBookingData("date", event.target.value)} /><span className="field-label time-label">Demo time window</span><div className="slot-grid">{["9:00 AM – 11:00 AM", "11:00 AM – 1:00 PM", "2:00 PM – 4:00 PM", "4:00 PM – 6:00 PM"].map((slot) => <button className={`slot-button${bookingData.slot === slot ? " chosen" : ""}`} key={slot} type="button" onClick={() => updateBookingData("slot", slot)}><Clock3 size={14} />{slot}{bookingData.slot === slot && <Check size={14} />}</button>)}</div></div>
                    )}
                    {bookingStep === 4 && (
                      <div className="wizard-content"><span className="step-kicker">STEP 5 OF 6</span><h2>Where should we go?</h2><p>Use a sample address for this demo; no address is sent to a server.</p><label className="field-label" htmlFor="booking-address">Service address</label><textarea id="booking-address" className="form-control" rows="3" maxLength="300" value={bookingData.address} onChange={(event) => updateBookingData("address", event.target.value)} placeholder="Street address, area, city and postal code" /><div className="demo-inline"><MapPin size={15} />Map pin selection is not connected in this demo.</div></div>
                    )}
                    {bookingStep === 5 && (
                      <div className="wizard-content"><span className="step-kicker">STEP 6 OF 6</span><h2>Review your demo booking</h2><p>Check the information before creating a local demo reference.</p><div className="review-list"><div><span>Service</span><strong>{booking.service}</strong></div><div><span>Provider</span><strong>{booking.name} <em>· sample</em></strong></div><div><span>Requirement</span><strong>{bookingData.requirement}</strong></div>{bookingData.notes && <div><span>Extra details</span><strong>{bookingData.notes}</strong></div>}<div><span>Schedule</span><strong>{formatDate(bookingData.date)} · {bookingData.slot}</strong></div><div><span>Address</span><strong>{bookingData.address}</strong></div><div><span>Illustrative price*</span><strong>{money(booking.price)}*</strong></div></div><div className="notice-box"><ShieldCheck size={17} /><span>This is a local simulation. No service provider will receive this request; the displayed price is not a quote.</span></div></div>
                    )}
                    {notice && <div className="form-error" role="alert">{notice}</div>}
                    <div className="wizard-footer"><button className="button button-quiet" type="button" onClick={() => bookingStep > 0 ? (setBookingStep((step) => step - 1), setNotice("")) : navigate("map")}><ArrowLeft size={15} />{bookingStep === 0 ? "Cancel" : "Back"}</button>{bookingStep === 5 ? <button className="button button-primary" type="button" onClick={confirmDemoBooking}>Create demo booking <ArrowRight size={15} /></button> : <button className="button button-primary" type="button" onClick={continueBooking}>Continue <ArrowRight size={15} /></button>}</div>
                  </div>
                  <aside className="booking-aside"><div className="aside-card"><div className={`provider-avatar ${booking.color}`}>{booking.initials}<span className="avatar-icon"><Settings2 size={13} /></span></div><span className="eyebrow">YOUR SAMPLE PROVIDER</span><h3>{booking.name}</h3><p>{booking.service}</p><div className="aside-divider" /><div className="aside-stat"><span>Illustrative starting price</span><strong>{money(booking.price)}*</strong></div><div className="aside-stat"><span>Demo rating</span><strong><Star size={13} fill="currentColor" /> {booking.rating}</strong></div><div className="aside-stat"><span>Availability</span><strong className="available-label">Demo only</strong></div></div><div className="notice-box"><CircleHelp size={17} /><span>ServiceEase is a frontend demo. Authentication, provider matching, payments, notifications and booking services are not connected.</span></div></aside>
                </div>
              </>
            ) : (
              <div className="confirmation-card"><div className="confirmation-icon"><Check size={30} /></div><span className="eyebrow">DEMO FLOW COMPLETE</span><h1>Your demo request is ready</h1><p>A reference was generated locally to show how a confirmation could look. <strong>No real booking was created.</strong></p><div className="reference-box"><span>Demo reference</span><strong>{bookings[0]?.id}</strong><span className="demo-pill"><span className="demo-dot" />SIMULATED</span></div><div className="confirmation-details"><div><CalendarDays size={17} /><span>{formatDate(bookingData.date)} · {bookingData.slot}</span></div><div><MapPin size={17} /><span>{bookingData.address}</span></div></div><div className="confirmation-actions"><button className="button button-primary" type="button" onClick={() => openTracking(bookings[0])}>View demo tracking <ArrowRight size={15} /></button><button className="button button-secondary" type="button" onClick={() => navigate("bookings")}>My bookings</button></div></div>
            )}
          </section>
        )}

        {page === "bookings" && (
          <section className="account-page">
            <div className="page-heading"><div><span className="eyebrow">YOUR SERVICE JOURNEY</span><h1>My bookings</h1><p>Local demo records in this browser session only.</p></div><button className="button button-primary" type="button" onClick={() => navigate("map")}>Book a demo service <ArrowRight size={15} /></button></div>
            <div className="history-banner"><span className="demo-dot" /><span><strong>Demo history</strong> — these are illustrative sample bookings, not your personal or real booking history.</span></div>
            <div className="booking-history-list">{bookings.map((item) => {
              const provider = providers.find((entry) => entry.id === item.providerId);
              return <article className="history-card" key={item.id}><div className={`provider-avatar ${provider.color}`}>{provider.initials}</div><div className="history-main"><div className="history-heading"><div><span className="demo-reference">{item.id} · DEMO</span><h3>{provider.service}</h3><p>{provider.name}</p></div><span className={`status-pill ${item.status === "Completed" ? "status-complete" : "status-active"}`}><span className="status-dot" />{item.status}</span></div><div className="history-meta"><span><CalendarDays size={14} />{formatDate(item.date)} · {item.slot}</span><span><MapPin size={14} />{item.address}</span><span><Clock3 size={14} />{item.updated}</span></div><div className="history-actions"><button className="button button-secondary button-small" type="button" onClick={() => openTracking(item)}>Track demo <ArrowRight size={14} /></button>{item.status === "Completed" && <button className="button button-quiet button-small" type="button" onClick={() => setNotice(`rating-${item.id}`)}><Star size={14} />{item.rating ? `Rated ${item.rating}/5` : "Rate demo"}</button>}</div>{notice === `rating-${item.id}` && !item.rating && <RatingPanel onSubmit={(rating) => submitFeedback(item.id, rating)} onCancel={() => setNotice("")} />}</div></article>;
            })}</div>
          </section>
        )}

        {page === "tracking" && (
          <section className="tracking-page">
            <button className="back-link" type="button" onClick={() => navigate("bookings")}><ArrowLeft size={15} /> Back to my bookings</button>
            {!trackingBooking ? (
              <div className="empty-state tracking-empty"><MapPin size={30} /><h2>Choose a booking to track</h2><p>Tracking in this prototype is a static simulation, not live provider data.</p><button className="button button-primary" type="button" onClick={() => navigate("bookings")}>View demo bookings <ArrowRight size={15} /></button></div>
            ) : (() => {
              const provider = providers.find((entry) => entry.id === trackingBooking.providerId);
              const activeIndex = Math.max(0, bookingStatuses.indexOf(trackingBooking.status));
              return <div className="tracking-content"><div className="page-heading"><div><span className="eyebrow">DEMO TRACKING · NOT LIVE</span><h1>Service tracking</h1><p>Reference {trackingBooking.id}</p></div><span className="demo-pill"><span className="demo-dot" />Simulated updates</span></div><div className="tracking-layout"><div className="tracking-main-card"><div className="tracking-status"><div><span className="eyebrow">CURRENT DEMO STATUS</span><h2>{trackingBooking.status}</h2><p><Clock3 size={14} /> Last update: {trackingBooking.updated}</p></div><span className="tracking-status-icon"><MapPin size={22} /></span></div><div className="timeline">{bookingStatuses.map((status, index) => <div className={`timeline-row${index < activeIndex ? " complete" : ""}${index === activeIndex ? " active" : ""}`} key={status}><span className="timeline-marker">{index < activeIndex ? <Check size={12} /> : index + 1}</span><div><strong>{status}</strong><span>{index < activeIndex ? "Demo milestone · simulated" : index === activeIndex ? "Current demo state · simulated" : "Not yet reached"}</span></div></div>)}</div><div className="notice-box tracking-disclaimer"><ShieldCheck size={17} /><span>Movement, status, arrival time and notifications are not connected to any provider or tracking source. This timeline is static illustrative data.</span></div></div><aside className="tracking-sidebar"><div className="tracking-provider-card"><div className={`provider-avatar ${provider.color}`}>{provider.initials}</div><span className="eyebrow">SAMPLE PROVIDER</span><h3>{provider.name}</h3><p>{provider.service}</p><div className="aside-divider" /><div className="aside-stat"><span>Appointment</span><strong>{formatDate(trackingBooking.date)}</strong></div><div className="aside-stat"><span>Time window</span><strong>{trackingBooking.slot}</strong></div><div className="aside-stat"><span>Provider location</span><strong>Unavailable · demo</strong></div></div><button className="assistant-inline-button" type="button" onClick={() => { setAssistantOpen(true); setAssistantMessages((messages) => [...messages, { role: "assistant", text: `This demo shows “${trackingBooking.status}” for ${provider.service}. No real tracking data, provider location, or ETA is available.` }]); }}><Sparkles size={17} />Ask about this status <ArrowRight size={14} /></button></aside></div></div>;
            })()}
          </section>
        )}

        {page === "profile" && (
          <section className="profile-page"><div className="page-heading"><div><span className="eyebrow">YOUR SPACE</span><h1>Profile</h1><p>A profile screen concept for the ServiceEase demo.</p></div></div><div className="profile-card"><span className="profile-avatar large">M</span><div><h2>Demo profile</h2><p>No account is signed in. Authentication and saved personal details are not implemented.</p><span className="demo-pill"><span className="demo-dot" />Unauthenticated demo</span></div></div><div className="profile-help"><CircleHelp size={20} /><div><strong>Need help?</strong><p>Support messaging is not connected in this frontend-only prototype.</p></div><button className="button button-secondary" type="button" onClick={() => setAssistantOpen(true)}>Open demo assistant</button></div></section>
        )}
      </main>

      <footer className="site-footer"><span>service<span className="footer-brand-accent">ease</span> <span className="footer-separator">·</span> Interactive marketplace prototype</span><span>Illustrative demo data only. No real services, bookings or live tracking.</span></footer>

      <button className={`floating-assistant${assistantOpen ? " hidden" : ""}`} type="button" onClick={() => setAssistantOpen(true)} aria-label="Open demo assistant"><Sparkles size={19} /><span>Ask ServiceEase</span><span className="assistant-demo-indicator">DEMO</span></button>
      {assistantOpen && <div className="assistant-panel" role="dialog" aria-label="ServiceEase demo assistant"><div className="assistant-header"><div className="assistant-header-icon"><Sparkles size={17} /></div><div><strong>ServiceEase assistant</strong><span>Rule-based demo · not live AI</span></div><button type="button" className="icon-button" onClick={() => setAssistantOpen(false)} aria-label="Close assistant"><X size={18} /></button></div><div className="assistant-messages">{assistantMessages.map((message, index) => <div className={`chat-message ${message.role}`} key={`${index}-${message.role}`}>{message.text}</div>)}<div className="quick-prompts">{["Find home help", "Show affordable options", "Explore the map"].map((text) => <button key={text} type="button" onClick={() => { setAssistantInput(text); }}>{text}</button>)}</div></div><form className="assistant-input" onSubmit={sendAssistant}><input value={assistantInput} onChange={(event) => setAssistantInput(event.target.value)} placeholder="Tell me what you're looking for…" aria-label="Message demo assistant" /><button type="submit" aria-label="Send message" disabled={!assistantInput.trim()}><Send size={16} /></button></form><div className="assistant-disclaimer">Uses local keyword rules. Messages are not sent to a real AI or saved.</div></div>}
    </div>
  );
}

function RatingPanel({ onSubmit, onCancel }) {
  const [rating, setRating] = useState(0);
  return <div className="rating-panel"><div><strong>How was this demo service?</strong><button type="button" className="rating-close" aria-label="Cancel rating" onClick={onCancel}><X size={15} /></button></div><p>This sample rating stays in this browser session.</p><div className="rating-stars" role="radiogroup" aria-label="Rate the sample service">{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" role="radio" aria-checked={rating === value} aria-label={`${value} star${value === 1 ? "" : "s"}`} className={rating >= value ? "star-active" : ""} onClick={() => setRating(value)}><Star size={24} fill={rating >= value ? "currentColor" : "none"} /></button>)}</div><div className="rating-actions"><button className="button button-primary button-small" type="button" disabled={!rating} onClick={() => onSubmit(rating)}>Save demo rating</button><button className="button button-quiet button-small" type="button" onClick={onCancel}>Cancel</button></div></div>;
}

export default App;
