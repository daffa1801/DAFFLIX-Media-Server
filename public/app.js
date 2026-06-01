// Premium Toast Notification System
function showPremiumToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'premium-toast toast-' + type;

  let icon = '🔔';
  if (type === 'success') icon = '✨';
  if (type === 'error') icon = '🔴';
  if (type === 'info') icon = 'ℹ️';
  if (type === 'warning') icon = '⚠️';

  toast.innerHTML = ' <span style="font-size: 18px; flex-shrink: 0;">' + icon + '</span>' +
    '<div class="toast-content">' + message + '</div>' +
    '<span class="toast-close" onclick="this.parentElement.remove()">×</span>';

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('show');
  }, 50);

  setTimeout(() => {
    toast.classList.remove('show');
    toast.classList.add('hide');
    setTimeout(() => {
      toast.remove();
    }, 500);
  }, 4000);
}

// Override standard browser alert with premium glassmorphic toast
window.alert = function(message) {
  let type = 'success';
  const msgLower = message.toLowerCase();
  if (msgLower.includes('gagal') || msgLower.includes('salah') || msgLower.includes('error') || msgLower.includes('ditolak') || msgLower.includes('tidak didukung') || msgLower.includes('peringatan') || msgLower.includes('batal')) {
    type = 'error';
  } else if (msgLower.includes('selamat') || msgLower.includes('sukses') || msgLower.includes('berhasil') || msgLower.includes('ditambahkan') || msgLower.includes('bersih')) {
    type = 'success';
  } else {
    type = 'info';
  }
  showPremiumToast(message, type);
};

// Player visual feedback variables
let feedbackTimeout = null;
function showPlayerFeedback(icon, text) {
  const feedbackToast = document.getElementById('playerFeedbackToast');
  const iconEl = document.getElementById('playerFeedbackIcon');
  const textEl = document.getElementById('playerFeedbackText');
  
  if (!feedbackToast || !iconEl || !textEl) return;
  
  iconEl.textContent = icon;
  textEl.textContent = text;
  
  feedbackToast.classList.add('show');
  
  clearTimeout(feedbackTimeout);
  feedbackTimeout = setTimeout(() => {
    feedbackToast.classList.remove('show');
  }, 1500);
}

// Global Application State
let mediaDatabase = { movies: [], series: [], songs: [] };
let activeMedia = null; // Currently playing or viewed item
let progressInterval = null;
let pollTimeout = null;
let cachedRandomRecommendations = null;

// Session-based job tracking sets for post-conversion backup confirmation
const sessionQueuedJobs = new Set();
const promptedJobs = new Set();

// Admin Mode Management
function getAdminToken() {
  return localStorage.getItem('dafflix_admin_token') || '';
}

function isAdminActive() {
  return getAdminToken() !== '';
}

function updateAdminUI() {
  const lockedIcon = document.getElementById('adminLockedIcon');
  const unlockedIcon = document.getElementById('adminUnlockedIcon');
  const settingsBtn = document.getElementById('settingsBtn');
  const adminScanBtn = document.getElementById('adminScanBtn');
  const adminOpenFolderBtn = document.getElementById('adminOpenFolderBtn');
  const adminOpenSubtitlesBtn = document.getElementById('adminOpenSubtitlesBtn');
  const adminDuplicatesBtn = document.getElementById('adminDuplicatesBtn');
  const adminBackupsBtn = document.getElementById('adminBackupsBtn');
  
  // Navbar Admin items
  const navDivider = document.getElementById('navDivider');
  const navSubBtn = document.getElementById('navSubBtn');
  const navAddSeriesBtn = document.getElementById('navAddSeriesBtn');
  const navDriveBtn = document.getElementById('navDriveBtn');
  
  // Shortcuts Banner shelf
  const shortcutsBanner = document.getElementById('shortcutsBanner');
  
  if (isAdminActive()) {
    if (lockedIcon) lockedIcon.classList.add('hidden');
    if (unlockedIcon) unlockedIcon.classList.remove('hidden');
    if (settingsBtn) settingsBtn.classList.remove('hidden');
    if (adminScanBtn) adminScanBtn.classList.remove('hidden');
    if (adminOpenFolderBtn) adminOpenFolderBtn.classList.remove('hidden');
    if (adminOpenSubtitlesBtn) adminOpenSubtitlesBtn.classList.remove('hidden');
    if (adminDuplicatesBtn) adminDuplicatesBtn.classList.remove('hidden');
    if (adminBackupsBtn) adminBackupsBtn.classList.remove('hidden');
    
    // Show Admin navbar actions
    if (navDivider) navDivider.classList.remove('hidden');
    if (navSubBtn) navSubBtn.classList.remove('hidden');
    if (navAddSeriesBtn) navAddSeriesBtn.classList.remove('hidden');
    if (navDriveBtn) navDriveBtn.classList.remove('hidden');
    
    // Show shortcuts banner shelf
    if (shortcutsBanner) shortcutsBanner.classList.remove('hidden');
  } else {
    if (lockedIcon) lockedIcon.classList.remove('hidden');
    if (unlockedIcon) unlockedIcon.classList.add('hidden');
    if (settingsBtn) settingsBtn.classList.add('hidden'); // Hide settings for non-admins
    if (adminScanBtn) adminScanBtn.classList.add('hidden');
    if (adminOpenFolderBtn) adminOpenFolderBtn.classList.add('hidden');
    if (adminOpenSubtitlesBtn) adminOpenSubtitlesBtn.classList.add('hidden');
    if (adminDuplicatesBtn) adminDuplicatesBtn.classList.add('hidden');
    if (adminBackupsBtn) adminBackupsBtn.classList.add('hidden');
    
    // Hide Admin navbar actions
    if (navDivider) navDivider.classList.add('hidden');
    if (navSubBtn) navSubBtn.classList.add('hidden');
    if (navAddSeriesBtn) navAddSeriesBtn.classList.add('hidden');
    if (navDriveBtn) navDriveBtn.classList.add('hidden');
    
    // Hide shortcuts banner shelf
    if (shortcutsBanner) shortcutsBanner.classList.add('hidden');
  }
  
  // Update "Kelola Profil" button text and styling based on admin mode
  const manageProfilesBtn = document.getElementById('manageProfilesBtn');
  if (manageProfilesBtn) {
    if (isAdminActive()) {
      manageProfilesBtn.textContent = 'Selesai Mengelola';
      manageProfilesBtn.style.borderColor = 'var(--primary-color)';
      manageProfilesBtn.style.color = '#fff';
      manageProfilesBtn.style.background = 'rgba(229, 9, 20, 0.1)';
    } else {
      manageProfilesBtn.textContent = 'Kelola Profil';
      manageProfilesBtn.style.borderColor = 'var(--text-muted)';
      manageProfilesBtn.style.color = 'var(--text-muted)';
      manageProfilesBtn.style.background = 'transparent';
    }
  }

  // Auto-reload profiles list in selector overlay if open to reflect new admin status immediately
  const overlay = document.getElementById('profileSelectorOverlay');
  if (overlay && !overlay.classList.contains('hidden')) {
    loadProfiles();
  }
}

function toggleAdminMode() {
  if (isAdminActive()) {
    if (confirm('Apakah Anda ingin keluar dari Mode Admin?')) {
      localStorage.removeItem('dafflix_admin_token');
      cachedRandomRecommendations = null;
      updateAdminUI();
      fetchMediaLibrary();
      alert('Anda telah keluar dari Mode Admin.');
      if (activeMedia) {
        closeModal();
        openMediaDetails(activeMedia);
      }
    }
  } else {
    toggleAdminLoginModal(true);
  }
}

function toggleAdminLoginModal(show = null) {
  const modal = document.getElementById('adminLoginModal');
  const errorEl = document.getElementById('adminLoginError');
  const pwdInput = document.getElementById('adminPasswordInput');
  
  if (errorEl) errorEl.classList.add('hidden');
  if (pwdInput) pwdInput.value = '';
  
  const isHidden = modal.classList.contains('hidden');
  const shouldShow = show !== null ? show : isHidden;
  
  modal.classList.toggle('hidden', !shouldShow);
  if (shouldShow && pwdInput) {
    setTimeout(() => pwdInput.focus(), 100);
  }
}

async function submitAdminLogin() {
  const pwdInput = document.getElementById('adminPasswordInput');
  const errorEl = document.getElementById('adminLoginError');
  const password = pwdInput ? pwdInput.value : '';
  
  if (!password) {
    alert('Masukkan password terlebih dahulu!');
    return;
  }
  
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    
    if (res.ok) {
      const data = await res.json();
      localStorage.setItem('dafflix_admin_token', data.token);
      cachedRandomRecommendations = null;
      toggleAdminLoginModal(false);
      updateAdminUI();
      fetchMediaLibrary();
      alert('Selamat Datang Admin! Fitur manajemen kini terbuka.');
      if (activeMedia) {
        closeModal();
        openMediaDetails(activeMedia);
      }
    } else {
      if (errorEl) errorEl.classList.remove('hidden');
    }
  } catch (err) {
    console.error(err);
    alert('Gagal terhubung ke server untuk verifikasi.');
  }
}

// Page Load Initializations
document.addEventListener('DOMContentLoaded', () => {
  // Initialize Active Profile UI representation
  const savedProfileId = localStorage.getItem('dafflix_active_profile_id');
  const savedProfileName = localStorage.getItem('dafflix_active_profile_name') || 'Utama';
  const savedProfileColor = localStorage.getItem('dafflix_active_profile_color') || '#e50914';
  
  const navbarAvatarIcon = document.getElementById('navbarAvatarIcon');
  if (navbarAvatarIcon) {
    navbarAvatarIcon.style.backgroundColor = savedProfileColor;
    navbarAvatarIcon.textContent = savedProfileName.charAt(0).toUpperCase();
  }
  
  if (savedProfileId) {
    closeProfileSelector();
  } else {
    openProfileSelector();
  }

  // Explicitly clear search bar to prevent browser autofill (e.g. Ben 10 Omniverse) on startup
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.value = '';
  }

  fetchMediaLibrary();
  initNavbarScroll();
  initPlayerEventListeners();
  pollConversionStatus();
  updateAdminUI(); // Initialize Admin UI state
  initDragAndDropSubtitles(); // Bind premium drag and drop subtitle triggers
  setInterval(fetchMediaLibrary, 12000);   // Auto-sync and refresh media library cards every 12 seconds
});

// Navbar background change on scroll
function initNavbarScroll() {
  const navbar = document.getElementById('navbar');
  window.addEventListener('scroll', () => {
    if (window.scrollY > 50) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
  });
}

// Generate premium, unique linear gradients based on text content hash
// This guarantees beautiful, unique placeholder "poster" art for every movie
function generateMeshGradient(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash);
  }
  
  const h1 = Math.abs(hash % 360);
  const h2 = (h1 + 120) % 360;
  const s = 65 + (hash % 15); // 65% - 80% saturation
  const l = 20 + (hash % 10);  // 20% - 30% lightness (aesthetic dark tones)
  
  return `linear-gradient(135deg, hsl(${h1}, ${s}%, ${l}%) 0%, hsl(${h2}, ${s}%, ${l + 15}%) 100%)`;
}

// Update dynamic media counts in navbar and hero stats
function updateNavbarCounts() {
  const moviesCount = mediaDatabase.movies?.length || 0;
  const seriesCount = mediaDatabase.series?.length || 0;
  const songsCount = mediaDatabase.songs?.length || 0;

  const moviesEl = document.getElementById('navLinkMovies');
  const seriesEl = document.getElementById('navLinkSeries');
  const songsEl = document.getElementById('navLinkSongs');

  if (moviesEl) {
    moviesEl.innerHTML = `Film <span class="nav-count-badge">${moviesCount}</span>`;
  }
  if (seriesEl) {
    seriesEl.innerHTML = `Series <span class="nav-count-badge">${seriesCount}</span>`;
  }
  if (songsEl) {
    songsEl.innerHTML = `Song Vids <span class="nav-count-badge">${songsCount}</span>`;
  }

  const heroMovie = document.getElementById('heroMovieCount');
  const heroSeries = document.getElementById('heroSeriesCount');
  const heroSong = document.getElementById('heroSongCount');

  if (heroMovie) heroMovie.textContent = moviesCount;
  if (heroSeries) heroSeries.textContent = seriesCount;
  if (heroSong) heroSong.textContent = songsCount;
}

// Fetch Media library from Backend API
async function fetchMediaLibrary() {
    try {
    const profileId = getActiveProfileId();
    const token = localStorage.getItem('dafflix_profile_token_' + profileId) || '';
    const res = await fetch('/api/media', {
      headers: {
        'X-Admin-Token': getAdminToken(),
        'x-profile-id': profileId,
        'x-profile-token': token
      }
    });
    });
    if (!res.ok) throw new Error('API fetch failed');
    
    const prevCount = (mediaDatabase.movies?.length || 0) + (mediaDatabase.series?.length || 0) + (mediaDatabase.songs?.length || 0);
    mediaDatabase = await res.json();
    const newCount = (mediaDatabase.movies?.length || 0) + (mediaDatabase.series?.length || 0) + (mediaDatabase.songs?.length || 0);
    
    if (newCount !== prevCount) {
      cachedRandomRecommendations = null;
    }
    
    // Populate dynamic select dropdowns based on actual media metadata
    populateFilterOptions('movies');
    populateFilterOptions('series');
    
    renderMediaLists();
    renderContinueWatching();
    setupFeaturedHero();
    updateNavbarCounts();
  } catch (error) {
    console.error('Error fetching media database:', error);
    showEmptyState(true, 'Koneksi ke server gagal. Pastikan server sudah berjalan.');
  }
}

// Render dynamic shelves / rows
// Helper to create HTML for horizontal scrollable shelves dynamically
function createShelfHTML(title, rowId, actionHtml = '') {
  return `
    <section class="shelf">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; padding-right: 2px; flex-wrap: wrap; gap: 8px;">
        <h2 class="shelf-title" style="margin-bottom: 0;">${title}</h2>
        ${actionHtml}
      </div>
      <div class="shelf-wrapper">
        <button class="scroll-btn scroll-left" onclick="scrollShelf(this, -1)">&#10094;</button>
        <div class="shelf-row" id="${rowId}"></div>
        <button class="scroll-btn scroll-right" onclick="scrollShelf(this, 1)">&#10095;</button>
      </div>
    </section>
  `;
}

function reshuffleRecommendations() {
  const icon = document.querySelector('.refresh-icon');
  if (icon) {
    icon.style.transform = 'rotate(360deg)';
  }
  cachedRandomRecommendations = null;
  setTimeout(() => {
    renderMediaLists();
  }, 250);
}

function renderMediaLists() {
  const moviesRow = document.getElementById('moviesRow');
  const seriesRow = document.getElementById('seriesRow');
  const songsRow = document.getElementById('songsRow');
  const dynamicHomeShelves = document.getElementById('dynamicHomeShelves');
  const moviesShelf = document.getElementById('moviesShelf');
  const seriesShelf = document.getElementById('seriesShelf');
  const songsShelf = document.getElementById('songsShelf');

  // Clear hardcoded rows
  if (moviesRow) moviesRow.innerHTML = '';
  if (seriesRow) seriesRow.innerHTML = '';
  if (songsRow) songsRow.innerHTML = '';
  if (dynamicHomeShelves) {
    dynamicHomeShelves.innerHTML = '';
  }

  // Determine active tab
  const activeTab = document.querySelector('.nav-links a.active')?.getAttribute('onclick')?.includes('movies') ? 'movies' :
                    (document.querySelector('.nav-links a.active')?.getAttribute('onclick')?.includes('series') ? 'series' : 
                    (document.querySelector('.nav-links a.active')?.getAttribute('onclick')?.includes('songs') ? 'songs' : 'all'));

  // Retrieve search input query
  const searchQuery = document.getElementById('searchInput')?.value.toLowerCase().trim() || '';
  const isSearching = searchQuery !== '';

  // Filter media lists based on tab selection
  let filteredMovies = mediaDatabase.movies || [];
  let filteredSeries = mediaDatabase.series || [];
  let filteredSongs = mediaDatabase.songs || [];

  // Toggle Continue Watching Shelf based on search query and active tab
  const continueShelf = document.getElementById('continueWatchingShelf');
  if (continueShelf) {
    if (isSearching || activeTab !== 'all') {
      continueShelf.classList.add('hidden');
    } else {
      // Let renderContinueWatching handle displaying if items exist
      renderContinueWatching();
    }
  }

  if (activeTab === 'movies') {
    filteredSeries = [];
    filteredSongs = [];
    
    const movieGenre = document.getElementById('movieGenreFilter')?.value || 'all';
    const movieYear = document.getElementById('movieYearFilter')?.value || 'all';
    
    if (movieGenre !== 'all') {
      filteredMovies = filteredMovies.filter(m => m.genres && m.genres.split(',').map(g => g.trim().toLowerCase()).includes(movieGenre.toLowerCase()));
    }
    if (movieYear !== 'all') {
      filteredMovies = filteredMovies.filter(m => m.year && m.year.toString().trim() === movieYear.toString().trim());
    }
  } else if (activeTab === 'series') {
    filteredMovies = [];
    filteredSongs = [];
    
    const seriesGenre = document.getElementById('seriesGenreFilter')?.value || 'all';
    const seriesYear = document.getElementById('seriesYearFilter')?.value || 'all';
    
    if (seriesGenre !== 'all') {
      filteredSeries = filteredSeries.filter(s => s.genres && s.genres.split(',').map(g => g.trim().toLowerCase()).includes(seriesGenre.toLowerCase()));
    }
    if (seriesYear !== 'all') {
      filteredSeries = filteredSeries.filter(s => s.year && s.year.toString().trim() === seriesYear.toString().trim());
    }
  } else if (activeTab === 'songs') {
    filteredMovies = [];
    filteredSeries = [];
  }

  // Apply search query filtering across multiple metadata fields (title, genres, overview, year)
  if (isSearching) {
    if (filteredMovies.length > 0) {
      filteredMovies = filteredMovies.filter(m => 
        m.title.toLowerCase().includes(searchQuery) ||
        (m.genres && m.genres.toLowerCase().includes(searchQuery)) ||
        (m.overview && m.overview.toLowerCase().includes(searchQuery)) ||
        (m.year && m.year.toString().includes(searchQuery))
      );
    }
    if (filteredSeries.length > 0) {
      filteredSeries = filteredSeries.filter(s => 
        s.title.toLowerCase().includes(searchQuery) ||
        (s.genres && s.genres.toLowerCase().includes(searchQuery)) ||
        (s.overview && s.overview.toLowerCase().includes(searchQuery)) ||
        (s.year && s.year.toString().includes(searchQuery))
      );
    }
    if (filteredSongs.length > 0) {
      filteredSongs = filteredSongs.filter(s => 
        s.title.toLowerCase().includes(searchQuery) ||
        (s.artist && s.artist.toLowerCase().includes(searchQuery)) ||
        (s.genres && s.genres.toLowerCase().includes(searchQuery)) ||
        (s.overview && s.overview.toLowerCase().includes(searchQuery)) ||
        (s.year && s.year.toString().includes(searchQuery))
      );
    }
  }

  // Apply sorting based on user selection (A-Z, Z-A, Newest, Oldest)
  if (activeTab === 'movies') {
    const movieSort = document.getElementById('movieSortFilter')?.value || 'title-asc';
    filteredMovies.sort((a, b) => {
      if (movieSort === 'title-asc') {
        return a.title.localeCompare(b.title);
      } else if (movieSort === 'title-desc') {
        return b.title.localeCompare(a.title);
      } else if (movieSort === 'year-desc') {
        const yearA = parseInt(a.year, 10) || 0;
        const yearB = parseInt(b.year, 10) || 0;
        return yearB - yearA;
      } else if (movieSort === 'year-asc') {
        const yearA = parseInt(a.year, 10) || 0;
        const yearB = parseInt(b.year, 10) || 0;
        return yearA - yearB;
      }
      return 0;
    });
  } else if (activeTab === 'series') {
    const seriesSort = document.getElementById('seriesSortFilter')?.value || 'title-asc';
    filteredSeries.sort((a, b) => {
      if (seriesSort === 'title-asc') {
        return a.title.localeCompare(b.title);
      } else if (seriesSort === 'title-desc') {
        return b.title.localeCompare(a.title);
      } else if (seriesSort === 'year-desc') {
        const yearA = parseInt(a.year, 10) || 0;
        const yearB = parseInt(b.year, 10) || 0;
        return yearB - yearA;
      } else if (seriesSort === 'year-asc') {
        const yearA = parseInt(a.year, 10) || 0;
        const yearB = parseInt(b.year, 10) || 0;
        return yearA - yearB;
      }
      return 0;
    });
  } else if (activeTab === 'songs') {
    filteredSongs.sort((a, b) => a.title.localeCompare(b.title));
  }

  const hasMovies = filteredMovies.length > 0;
  const hasSeries = filteredSeries.length > 0;
  const hasSongs = filteredSongs.length > 0;

  if (!hasMovies && !hasSeries && !hasSongs) {
    if (isSearching) {
      showEmptyState(true, `Pencarian untuk "${searchQuery}" tidak ditemukan.`);
    } else {
      showEmptyState(true, 'Tidak ada video yang cocok dengan filter atau kata kunci pencarian.');
    }
    if (moviesShelf) moviesShelf.classList.add('hidden');
    if (seriesShelf) seriesShelf.classList.add('hidden');
    if (songsShelf) songsShelf.classList.add('hidden');
    if (dynamicHomeShelves) dynamicHomeShelves.classList.add('hidden');
    return;
  } else {
    showEmptyState(false);
  }

  // CENTRALIZED SHELF CONFIGURATION & VISIBILITY CONTROLLER
  if (activeTab === 'all' && !isSearching) {
    // 1. Browsing Homepage: Render beautiful dynamic shelves
    if (moviesShelf) moviesShelf.classList.add('hidden');
    if (seriesShelf) seriesShelf.classList.add('hidden');
    if (songsShelf) songsShelf.classList.add('hidden');
    if (dynamicHomeShelves) {
      dynamicHomeShelves.classList.remove('hidden');
      
      const allMedia = [...filteredMovies, ...filteredSeries, ...filteredSongs];
      
      // A. Random Recommendation Slider (Rekomendasi Acak)
      if (!cachedRandomRecommendations || cachedRandomRecommendations.length === 0 || !cachedRandomRecommendations.some(rec => allMedia.some(m => m.id === rec.id))) {
        const shuffled = [...allMedia].sort(() => 0.5 - Math.random());
        cachedRandomRecommendations = shuffled.slice(0, 10);
      }
      if (cachedRandomRecommendations.length > 0) {
        const shelfId = 'shelf-random-recs';
        const actionHtml = `
          <button onclick="reshuffleRecommendations()" class="shortcut-btn scan-btn" style="padding: 6px 12px; font-size: 11px; margin: 0; display: flex; align-items: center; gap: 6px;" title="Acak ulang film & series rekomendasi">
            <svg class="refresh-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="transition: transform 0.4s ease;">
              <polyline points="23 4 23 10 17 10"></polyline>
              <polyline points="1 20 1 14 7 14"></polyline>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
            </svg>
            Acak Ulang
          </button>
        `;
        dynamicHomeShelves.insertAdjacentHTML('beforeend', createShelfHTML('Rekomendasi Acak Untuk Anda', shelfId, actionHtml));
        const row = document.getElementById(shelfId);
        const validRecs = cachedRandomRecommendations.filter(rec => allMedia.some(m => m.id === rec.id));
        validRecs.forEach(item => row.appendChild(createMediaCard(item)));
      }
      
      // B. Trending Slider (Trending Minggu Ini)
      // High ratings + newer release years blended together
      const trending = [...allMedia]
        .filter(item => item.year && item.rating)
        .sort((a, b) => {
          const scoreA = (parseInt(a.year, 10) - 2000) * 1.5 + parseFloat(a.rating) * 2;
          const scoreB = (parseInt(b.year, 10) - 2000) * 1.5 + parseFloat(b.rating) * 2;
          return scoreB - scoreA;
        })
        .slice(0, 10);
      if (trending.length > 0) {
        const shelfId = 'shelf-trending';
        dynamicHomeShelves.insertAdjacentHTML('beforeend', createShelfHTML('Trending Minggu Ini', shelfId));
        const row = document.getElementById(shelfId);
        trending.forEach(item => row.appendChild(createMediaCard(item)));
      }
      
      // C. New Releases Slider (Rilis Terbaru)
      const newReleases = [...allMedia]
        .filter(item => item.year)
        .sort((a, b) => parseInt(b.year, 10) - parseInt(a.year, 10))
        .slice(0, 10);
      if (newReleases.length > 0) {
        const shelfId = 'shelf-new-releases';
        dynamicHomeShelves.insertAdjacentHTML('beforeend', createShelfHTML('Rilis Terbaru', shelfId));
        const row = document.getElementById(shelfId);
        newReleases.forEach(item => row.appendChild(createMediaCard(item)));
      }

      // D. Top Rated Slider (Peringkat Teratas)
      const topRated = [...allMedia]
        .filter(item => item.rating)
        .sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating))
        .slice(0, 10);
      if (topRated.length > 0) {
        const shelfId = 'shelf-top-rated';
        dynamicHomeShelves.insertAdjacentHTML('beforeend', createShelfHTML('Peringkat Teratas', shelfId));
        const row = document.getElementById(shelfId);
        topRated.forEach(item => row.appendChild(createMediaCard(item)));
      }

      // E. Indonesian Subtitled Slider (Koleksi Subtitel Indonesia)
      const subtitled = [...allMedia].filter(item => {
        if (item.type === 'series') {
          return item.seasons && item.seasons.some(s => s.episodes && s.episodes.some(e => e.hasSubtitle));
        }
        return item.hasSubtitle === true;
      }).slice(0, 10);
      if (subtitled.length > 0) {
        const shelfId = 'shelf-subtitled';
        dynamicHomeShelves.insertAdjacentHTML('beforeend', createShelfHTML('Koleksi Subtitel Indonesia', shelfId));
        const row = document.getElementById(shelfId);
        subtitled.forEach(item => row.appendChild(createMediaCard(item)));
      }

      // Song Vids Slider (Video Klip Musik)
      if (filteredSongs.length > 0) {
        const shelfId = 'shelf-songs-home';
        dynamicHomeShelves.insertAdjacentHTML('beforeend', createShelfHTML('Video Lagu & Musik Populer', shelfId));
        const row = document.getElementById(shelfId);
        filteredSongs.slice(0, 10).forEach(item => row.appendChild(createMediaCard(item)));
      }

      // F. Sliders dynamically split by Genre
      const genresSet = new Set();
      allMedia.forEach(item => {
        if (item.genres) {
          item.genres.split(',').forEach(g => {
            const clean = g.trim();
            if (clean && clean !== 'Film' && clean !== 'Series') {
              genresSet.add(clean);
            }
          });
        }
      });
      
      const genresArray = Array.from(genresSet).sort();
      genresArray.forEach(genre => {
        const genreMedia = allMedia.filter(item => 
          item.genres && item.genres.split(',').map(g => g.trim().toLowerCase()).includes(genre.toLowerCase())
        );
        if (genreMedia.length > 0) {
          const shelfId = `shelf-genre-${encodeURIComponent(genre.toLowerCase().replace(/\s+/g, '-'))}`;
          dynamicHomeShelves.insertAdjacentHTML('beforeend', createShelfHTML(`Pilihan Genre: ${genre}`, shelfId));
          const row = document.getElementById(shelfId);
          genreMedia.forEach(item => row.appendChild(createMediaCard(item)));
        }
      });
    }
  } else {
    // 2. Active search or Movie/Series tab: Render standard rows in grid/horizontal format
    if (dynamicHomeShelves) {
      dynamicHomeShelves.classList.add('hidden');
      dynamicHomeShelves.innerHTML = '';
    }

    // Render Movies Row
    if (hasMovies) {
      moviesShelf.classList.remove('hidden');
      filteredMovies.forEach(movie => {
        const card = createMediaCard(movie);
        moviesRow.appendChild(card);
      });
    } else {
      moviesShelf.classList.add('hidden');
    }

    // Render Series Row
    if (hasSeries) {
      seriesShelf.classList.remove('hidden');
      filteredSeries.forEach(show => {
        const card = createMediaCard(show);
        seriesRow.appendChild(card);
      });
    } else {
      seriesShelf.classList.add('hidden');
    }

    // Render Songs Row
    if (songsShelf) {
      if (hasSongs) {
        songsShelf.classList.remove('hidden');
        filteredSongs.forEach(song => {
          const card = createMediaCard(song);
          songsRow.appendChild(card);
        });
      } else {
        songsShelf.classList.add('hidden');
      }
    }
  }
}

// Populate select filters dynamically based on available media items
function populateFilterOptions(type) {
  const items = type === 'movies' ? mediaDatabase.movies : mediaDatabase.series;
  const genreFilter = document.getElementById(type === 'movies' ? 'movieGenreFilter' : 'seriesGenreFilter');
  const yearFilter = document.getElementById(type === 'movies' ? 'movieYearFilter' : 'seriesYearFilter');
  
  if (!genreFilter || !yearFilter) return;

  // Save current selection to avoid resetting during scans
  const currentGenre = genreFilter.value || 'all';
  const currentYear = yearFilter.value || 'all';

  // 1. Extract unique genres
  const genres = new Set();
  items.forEach(item => {
    if (item.genres) {
      item.genres.split(',').forEach(g => {
        const clean = g.trim();
        // Skip default generic Film/Series placeholders if other genres exist
        if (clean) genres.add(clean);
      });
    }
  });

  const sortedGenres = Array.from(genres).sort((a, b) => a.localeCompare(b));
  genreFilter.innerHTML = '<option value="all">Semua Genre</option>';
  sortedGenres.forEach(genre => {
    const opt = document.createElement('option');
    opt.value = genre;
    opt.textContent = genre;
    genreFilter.appendChild(opt);
  });

  // 2. Extract unique years
  const years = new Set();
  items.forEach(item => {
    if (item.year) {
      years.add(item.year.toString().trim());
    }
  });

  const sortedYears = Array.from(years).sort((a, b) => b.localeCompare(a));
  yearFilter.innerHTML = '<option value="all">Semua Tahun</option>';
  sortedYears.forEach(year => {
    const opt = document.createElement('option');
    opt.value = year;
    opt.textContent = year;
    yearFilter.appendChild(opt);
  });

  // Restore current value if it exists in the new list
  genreFilter.value = Array.from(genreFilter.options).some(o => o.value === currentGenre) ? currentGenre : 'all';
  yearFilter.value = Array.from(yearFilter.options).some(o => o.value === currentYear) ? currentYear : 'all';
}

// Trigger render updates when dropdown filters change
function applyFilters() {
  renderMediaLists();
}

// Create single media card DOM element
function createMediaCard(item) {
  const card = document.createElement('div');
  
  if (item.type === 'song') {
    card.className = 'media-card song-card';
    const meshBg = generateMeshGradient(item.title + ' ' + (item.artist || ''));
    const isReadyMp4 = item.ext && item.ext.toLowerCase() === '.mp4';
    card.innerHTML = `
      <div class="card-thumbnail song-thumbnail" style="background-image: ${meshBg};">
        <div class="song-vinyl-container">
          <div class="song-vinyl">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="music-icon-glow">
              <circle cx="12" cy="12" r="10"/>
              <circle cx="12" cy="12" r="3"/>
              <path d="M12 2a10 10 0 0 1 10 10"/>
            </svg>
          </div>
        </div>
        <div class="card-title song-title" title="${item.title}">${item.title}</div>
        <div class="song-artist" title="${item.artist || 'Unknown Artist'}">${item.artist || 'Unknown Artist'}</div>
        <div class="card-meta">
          <span class="card-type song-badge">SONG</span>
          <span class="card-duration">${item.size}</span>
          ${item.hasSubtitle ? `<span class="card-has-sub">SUB</span>` : ''}
          ${!isReadyMp4 ? `<span class="card-has-sub" style="background: #e50914 !important;">RAW</span>` : ''}
        </div>
      </div>
    `;
    card.addEventListener('click', () => openMediaDetails(item));
    return card;
  }

  card.className = 'media-card';
  
  // Use fetched TMDb/TVmaze poster if available, fallback to mesh gradient
  const background = item.poster 
    ? `linear-gradient(to top, rgba(0, 0, 0, 0.8) 0%, rgba(0, 0, 0, 0) 100%), url('${item.poster}')`
    : generateMeshGradient(item.title);
  
  const isSeries = item.type === 'series';
  const hasSub = isSeries 
    ? (item.seasons && item.seasons.some(s => s.episodes && s.episodes.some(e => e.hasSubtitle))) 
    : item.hasSubtitle;
  const subtitleBadge = hasSub ? `<span class="card-has-sub">SUB</span>` : '';
  const metaLabel = isSeries 
    ? `${item.seasons.length} Season` 
    : item.size;

  // Format first 2 genres for display on card
  const genresText = item.genres ? item.genres.split(', ').slice(0, 2).join(' • ') : '';
  const genresHtml = genresText ? `<div class="card-genres">${genresText}</div>` : '';

  card.innerHTML = `
    <div class="card-thumbnail" style="background-image: ${background}; background-size: cover; background-position: center;">
      <div class="card-title">${item.title}</div>
      ${genresHtml}
      <div class="card-meta">
        <span class="card-type">${isSeries ? 'Series' : 'Film'}</span>
        <span class="card-year">${item.year || ''}</span>
        <span class="card-duration">${metaLabel}</span>
        ${subtitleBadge}
      </div>
    </div>
  `;

  // Clicking triggers either movie playback or series modal selection
  card.addEventListener('click', () => openMediaDetails(item));
  
  return card;
}

// Continue Watching features using backend SQLite database
async function renderContinueWatching() {
  const row = document.getElementById('continueWatchingRow');
  const shelf = document.getElementById('continueWatchingShelf');
  
  row.innerHTML = '';
  
  try {
    const res = await fetch('/api/progress', {
      headers: {
        'X-Profile-ID': getActiveProfileId()
      }
    });
    if (!res.ok) throw new Error('API request failed');
    const items = await res.json();
    
    if (items.length === 0) {
      shelf.classList.add('hidden');
      return;
    }
    
    shelf.classList.remove('hidden');
    
    // Find matching backdrop from media database to display on Continue Watching (landscape)
    const findBackdrop = (progress) => {
      if (progress.isSeries) {
        const match = mediaDatabase.series.find(s => s.title.toLowerCase() === progress.seriesName.toLowerCase());
        return match ? (match.backdrop || match.poster) : null;
      } else {
        let match = mediaDatabase.movies.find(m => m.id === progress.id);
        if (!match && progress.title) {
          // Robust fallback: Match by title case-insensitively
          match = mediaDatabase.movies.find(m => m.title.toLowerCase() === progress.title.toLowerCase());
        }
        return match ? (match.backdrop || match.poster) : null;
      }
    };
    
    items.forEach(progress => {
      const card = document.createElement('div');
      card.className = 'continue-card';
      
      const backdropUrl = findBackdrop(progress);
      const background = backdropUrl
        ? `url('${backdropUrl}')`
        : generateMeshGradient(progress.title);
        
      const displayTitle = progress.isSeries 
        ? `${progress.seriesName} - S${progress.seasonName.replace(/\D/g, '')}E${progress.episodeNumber}`
        : progress.title;
        
      card.innerHTML = `
        <div class="continue-thumbnail" style="background-image: ${background};">
          <div class="continue-play-btn">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        </div>
        <div class="continue-progress-container">
          <div class="continue-progress-fill" style="width: ${progress.percentage}%;"></div>
        </div>
        <div class="continue-info-panel">
          <div class="continue-title" title="${displayTitle}">${displayTitle}</div>
          <div class="continue-meta">
            <span style="color: var(--primary-color); font-weight: 700;">${Math.floor(progress.percentage)}% selesai</span>
            <span>${progress.isSeries ? 'Episode' : 'Film'}</span>
          </div>
        </div>
      `;
      
      card.addEventListener('click', () => {
        // Find correct active database ID in case progress.id uses old relative path format
        let activeId = progress.id;
        if (!progress.isSeries) {
          const match = mediaDatabase.movies.find(m => m.title.toLowerCase() === progress.title.toLowerCase());
          if (match) activeId = match.id;
        } else {
          const matchShow = mediaDatabase.series.find(s => s.title.toLowerCase() === progress.seriesName.toLowerCase());
          if (matchShow && matchShow.seasons) {
            // Find episode within seasons
            for (const s of matchShow.seasons) {
              if (s.seasonName.toLowerCase() === progress.seasonName.toLowerCase()) {
                const ep = s.episodes.find(e => e.episodeNumber === progress.episodeNumber);
                if (ep) {
                  activeId = ep.id;
                  break;
                }
              }
            }
          }
        }

        // Direct resume video player
        startVideoPlayback({
          id: activeId,
          title: progress.isSeries ? `${progress.seriesName} - ${progress.seasonName} - Ep ${progress.episodeNumber}` : progress.title,
          hasSubtitle: progress.hasSubtitle,
          resumeTime: progress.time,
          isSeries: progress.isSeries,
          seriesName: progress.seriesName,
          seasonName: progress.seasonName,
          episodeNumber: progress.episodeNumber
        });
      });
      
      row.appendChild(card);
    });
  } catch (error) {
    console.error('Error rendering continue watching:', error);
    shelf.classList.add('hidden');
  }
}

// Global rotation state for Billboard Hero
let billboardInterval = null;
let billboardRotationList = [];
let billboardRotationIndex = 0;

// Set up features Hero billboard using scraped backdrop (Rotates every 10 seconds)
function setupFeaturedHero() {
  // Clear any existing rotation interval to prevent multiple schedulers
  if (billboardInterval) {
    clearInterval(billboardInterval);
    billboardInterval = null;
  }

  // Combine all movies and series
  const allMedia = [...mediaDatabase.movies, ...mediaDatabase.series];
  if (allMedia.length === 0) return;

  // Shuffle billboard items once to present a fresh premium layout on reload
  billboardRotationList = [...allMedia].sort(() => 0.5 - Math.random());
  billboardRotationIndex = 0;

  // Render a specific media item on the billboard banner
  function renderHero(featured) {
    if (!featured) return;

    const billboard = document.getElementById('billboard');
    const titleEl = document.getElementById('billboardTitle');
    const descEl = document.getElementById('billboardDescription');
    const playBtn = document.getElementById('billboardPlayBtn');
    const infoBtn = document.getElementById('billboardInfoBtn');

    if (!billboard || !titleEl || !descEl || !playBtn || !infoBtn) return;

    // Premium subtle opacity transition for billboard content
    const billboardContent = document.querySelector('.billboard-content');
    if (billboardContent) {
      billboardContent.style.opacity = '0';
      billboardContent.style.transform = 'translateY(10px)';
      billboardContent.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
    }

    setTimeout(() => {
      titleEl.textContent = featured.title;
      
      const descText = featured.overview && featured.overview.length > 10
        ? featured.overview
        : (featured.type === 'series'
          ? `Tonton seri epik "${featured.title}" langsung dari hard disk server Anda. Memiliki total ${featured.seasons.length} Season yang terorganisasi otomatis.`
          : `Tonton film "${featured.title}" berukuran ${featured.size} dalam format ${featured.ext.toUpperCase()} berkualitas tinggi secara lokal.`);
        
      descEl.textContent = descText;
      
      // Apply beautiful high-res backdrop
      if (featured.backdrop) {
        billboard.style.backgroundImage = `linear-gradient(to right, rgba(0, 0, 0, 0.8) 0%, rgba(0, 0, 0, 0.3) 60%, rgba(0,0,0,0.8) 100%), url('${featured.backdrop}')`;
      } else {
        billboard.style.backgroundImage = `linear-gradient(to right, rgba(0, 0, 0, 0.8) 0%, rgba(0, 0, 0, 0.3) 60%, rgba(0,0,0,0.8) 100%), url('https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=1925&auto=format&fit=crop')`;
      }
      
      // Update button triggers
      playBtn.onclick = () => {
        openMediaDetails(featured);
      };
      
      infoBtn.onclick = () => {
        openMediaDetails(featured);
      };

      if (billboardContent) {
        billboardContent.style.opacity = '1';
        billboardContent.style.transform = 'translateY(0)';
      }
    }, 500);
  }

  // Render initial billboard hero
  renderHero(billboardRotationList[billboardRotationIndex]);

  // Set up rotation interval every 10 seconds
  if (billboardRotationList.length > 1) {
    billboardInterval = setInterval(() => {
      billboardRotationIndex = (billboardRotationIndex + 1) % billboardRotationList.length;
      renderHero(billboardRotationList[billboardRotationIndex]);
    }, 10000);
  }
}

// Media detail modals with ratings, backdrops, and synopses
async function openMediaDetails(item) {
  activeMedia = item;
  const modal = document.getElementById('detailsModal');
  
  // Title editing interactive elements
  const modalTitle = document.getElementById('modalTitle');
  const editContainer = document.getElementById('modalTitleEditContainer');
  const actionContainer = document.getElementById('modalTitleActionContainer');
  const titleInput = document.getElementById('modalTitleInput');
  const editBtn = document.getElementById('modalEditTitleBtn');
  const deleteBtn = document.getElementById('modalDeleteBtn');
  const saveBtn = document.getElementById('btnSaveTitle');
  const cancelBtn = document.getElementById('btnCancelTitle');

  // Cover editing interactive elements
  const editCoverContainer = document.getElementById('modalCoverEditContainer');
  const coverInput = document.getElementById('modalCoverInput');
  const editCoverBtn = document.getElementById('modalEditCoverBtn');
  const saveCoverBtn = document.getElementById('btnSaveCover');
  const cancelCoverBtn = document.getElementById('btnCancelCover');

  // Reset to display state
  modalTitle.classList.remove('hidden');
  editContainer.classList.add('hidden');
  if (editCoverContainer) editCoverContainer.classList.add('hidden');
  if (isAdminActive()) {
    actionContainer.classList.remove('hidden');
  } else {
    actionContainer.classList.add('hidden');
  }

  // Edit button click handler
  editBtn.onclick = (e) => {
    e.stopPropagation();
    modalTitle.classList.add('hidden');
    editContainer.classList.remove('hidden');
    if (editCoverContainer) editCoverContainer.classList.add('hidden');
    actionContainer.classList.add('hidden');
    titleInput.value = item.title;
    titleInput.focus();
  };

  // Cancel button click handler
  cancelBtn.onclick = (e) => {
    e.stopPropagation();
    modalTitle.classList.remove('hidden');
    editContainer.classList.add('hidden');
    if (isAdminActive()) {
      actionContainer.classList.remove('hidden');
    } else {
      actionContainer.classList.add('hidden');
    }
  };

  // Cover Edit button click handler
  if (editCoverBtn) {
    editCoverBtn.onclick = (e) => {
      e.stopPropagation();
      modalTitle.classList.add('hidden');
      editContainer.classList.add('hidden');
      if (editCoverContainer) editCoverContainer.classList.remove('hidden');
      actionContainer.classList.add('hidden');
      coverInput.value = item.poster || '';
      coverInput.focus();
    };
  }

  // Cover Cancel button click handler
  if (cancelCoverBtn) {
    cancelCoverBtn.onclick = (e) => {
      e.stopPropagation();
      modalTitle.classList.remove('hidden');
      if (editCoverContainer) editCoverContainer.classList.add('hidden');
      if (isAdminActive()) {
        actionContainer.classList.remove('hidden');
      } else {
        actionContainer.classList.add('hidden');
      }
    };
  }

  // Cover Save button click handler
  if (saveCoverBtn) {
    saveCoverBtn.onclick = async (e) => {
      e.stopPropagation();
      const newPoster = coverInput.value.trim();
      
      try {
        const response = await fetch(`/api/media/${item.id}`, {
          method: 'PUT',
          headers: { 
            'Content-Type': 'application/json',
            'X-Admin-Token': getAdminToken()
          },
          body: JSON.stringify({ poster: newPoster })
        });
        if (response.ok) {
          item.poster = newPoster;
          
          // Dynamically update the modal's background/backdrop
          const modalBanner = document.querySelector('.modal-banner');
          if (newPoster) {
            modalBanner.style.backgroundImage = `linear-gradient(to top, var(--bg-card) 0%, rgba(20,20,20,0.2) 80%), url('${newPoster}')`;
          } else {
            modalBanner.style.backgroundImage = `linear-gradient(to top, var(--bg-card) 0%, rgba(20,20,20,0.2) 80%), ${generateMeshGradient(item.title)}`;
          }

          if (editCoverContainer) editCoverContainer.classList.add('hidden');
          modalTitle.classList.remove('hidden');
          if (isAdminActive()) {
            actionContainer.classList.remove('hidden');
          } else {
            actionContainer.classList.add('hidden');
          }
          fetchMediaLibrary(); // Refresh main lists
          alert('Cover poster berhasil diperbarui!');
        } else {
          let errMsg = 'Terjadi kesalahan.';
          try {
            const errorData = await response.json();
            errMsg = errorData.error || errMsg;
          } catch (err) {}
          alert('Gagal mengubah cover: ' + errMsg);
        }
      } catch (err) {
        console.error(err);
        alert('Gagal terhubung ke server.');
      }
    };
  }

  // Save button click handler
  saveBtn.onclick = async (e) => {
    e.stopPropagation();
    const newTitle = titleInput.value.trim();
    if (!newTitle) {
      alert('Judul tidak boleh kosong!');
      return;
    }

    // Collect all episode IDs if series to rename subfiles
    const episodeIds = [];
    if (item.type === 'series' && item.seasons) {
      item.seasons.forEach(season => {
        if (season.episodes) {
          season.episodes.forEach(ep => {
            episodeIds.push(ep.id);
          });
        }
      });
    }

    try {
      const response = await fetch(`/api/media/${item.id}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'X-Admin-Token': getAdminToken()
        },
        body: JSON.stringify({ title: newTitle, episodeIds })
      });
      if (response.ok) {
        item.title = newTitle;
        document.getElementById('modalTitle').textContent = newTitle;
        modalTitle.classList.remove('hidden');
        editContainer.classList.add('hidden');
        if (isAdminActive()) {
          actionContainer.classList.remove('hidden');
        } else {
          actionContainer.classList.add('hidden');
        }
        fetchMediaLibrary(); // Refresh main lists
      } else {
        let errMsg = 'Terjadi kesalahan.';
        try {
          const errorData = await response.json();
          errMsg = errorData.error || errMsg;
        } catch (e) {
          try {
            const textData = await response.text();
            errMsg = textData || errMsg;
          } catch (textErr) {}
        }
        alert('Gagal mengubah judul: ' + errMsg);
      }
    } catch (err) {
      console.error(err);
      alert('Gagal terhubung ke server.');
    }
  };

  // Delete button click handler
  deleteBtn.onclick = async (e) => {
    e.stopPropagation();
    
    // Nested confirmation options
    const deleteChoice = confirm(`PILIHAN PENGHAPUSAN MEDIA:\n\nApakah Anda ingin MENGHAPUS SECARA PERMANEN file video dari komputer/hard disk Anda?\n\n- Klik "OK" untuk Hapus Permanen dari Disk (menghapus file fisiknya).\n- Klik "Batal" untuk pilihan Sembunyikan Saja dari Library.`);
    
    let deletePhysical = false;
    if (deleteChoice) {
      const doubleConfirm = confirm(`PERINGATAN KERAS!\n\nAnda akan menghapus file fisik:\n"${item.title}"\nsecara permanen dari penyimpanan disk.\nTindakan ini TIDAK BISA dibatalkan.\n\nApakah Anda benar-benar yakin?`);
      if (!doubleConfirm) return;
      deletePhysical = true;
    } else {
      const hideConfirm = confirm(`Apakah Anda hanya ingin menyembunyikan "${item.title}" dari daftar menu DAFFLIX?\n(File video Anda akan aman dan tetap berada di hard disk).`);
      if (!hideConfirm) return;
      deletePhysical = false;
    }

    // Collect all episode IDs if series
    const episodeIds = [];
    if (item.type === 'series' && item.seasons) {
      item.seasons.forEach(season => {
        if (season.episodes) {
          season.episodes.forEach(ep => {
            episodeIds.push(ep.id);
          });
        }
      });
    }

    try {
      const response = await fetch(`/api/media/${item.id}`, {
        method: 'DELETE',
        headers: { 
          'Content-Type': 'application/json',
          'X-Admin-Token': getAdminToken()
        },
        body: JSON.stringify({ deletePhysical, episodeIds })
      });
      if (response.ok) {
        alert(deletePhysical ? 'Media berhasil dihapus secara fisik dari disk!' : 'Media berhasil disembunyikan dari library.');
        closeModal();
        fetchMediaLibrary();
      } else {
        let errMsg = 'Terjadi kesalahan.';
        try {
          const errorData = await response.json();
          errMsg = errorData.error || errMsg;
        } catch (e) {
          try {
            const textData = await response.text();
            errMsg = textData || errMsg;
          } catch (textErr) {}
        }
        alert('Gagal menghapus: ' + errMsg);
      }
    } catch (err) {
      console.error(err);
      alert('Gagal terhubung ke server.');
    }
  };

  document.getElementById('modalTitle').textContent = item.title;
  document.getElementById('modalYear').textContent = item.year || '2026';
  document.getElementById('modalFormat').textContent = item.rating ? `⭐ ${item.rating}` : (item.ext ? item.ext.replace('.', '').toUpperCase() : 'SERIES');
  document.getElementById('modalSize').textContent = item.genres || item.size || '';
  
  const modalBanner = document.querySelector('.modal-banner');
  if (item.backdrop) {
    modalBanner.style.backgroundImage = `linear-gradient(to top, var(--bg-card) 0%, rgba(20,20,20,0.2) 80%), url('${item.backdrop}')`;
  } else {
    modalBanner.style.backgroundImage = `linear-gradient(to top, var(--bg-card) 0%, rgba(20,20,20,0.2) 80%), ${generateMeshGradient(item.title)}`;
  }

  const descEl = document.getElementById('modalDescription');
  const subBadge = document.getElementById('modalSubBadge');
  const episodesSection = document.getElementById('episodesSection');
  const playBtn = document.getElementById('modalPlayBtn');

  const overviewText = item.type === 'song'
    ? `Putar video musik "${item.title}" oleh ${item.artist || 'Unknown Artist'} sekarang. Nikmati streaming audio visual berkualitas tinggi tanpa lag langsung di browser Anda.`
    : (item.overview && item.overview.length > 10
      ? item.overview
      : (item.type === 'movie'
        ? `Putar film "${item.title}" sekarang. Media server akan melayani streaming langsung ke browser Anda dengan pemutaran lancar tanpa lag di jaringan Wi-Fi lokal.`
        : `Tonton serial populer "${item.title}". Pilih Season dan episode di panel kanan untuk memutar langsung episode favorit Anda.`));

  descEl.textContent = overviewText;
  const convertBtn = document.getElementById('modalConvertBtn');
  const compressBtn = document.getElementById('modalCompressBtn');
  const deleteBackupBtn = document.getElementById('modalDeleteBackupBtn');
  if (deleteBackupBtn) deleteBackupBtn.classList.add('hidden');

  const subtitleManager = document.getElementById('modalSubtitleManager');

  if (item.type === 'movie' || item.type === 'song') {
    episodesSection.classList.add('hidden');
    playBtn.classList.remove('hidden');
    
    if (isAdminActive() && subtitleManager) {
      subtitleManager.classList.remove('hidden');
      switchSubtitleTab('upload');
    } else if (subtitleManager) {
      subtitleManager.classList.add('hidden');
    }

    // Check format compatibility: show Convert button if NOT .mp4
    if (item.ext && item.ext.toLowerCase() !== '.mp4') {
      if (isAdminActive()) {
        convertBtn.classList.remove('hidden');
      } else {
        convertBtn.classList.add('hidden');
      }
      convertBtn.onclick = () => {
        startConversion(item.id, item.title);
        closeModal();
      };
      if (compressBtn) compressBtn.classList.add('hidden');
    } else {
      convertBtn.classList.add('hidden');
      if (compressBtn) {
        if (isAdminActive()) {
          compressBtn.classList.remove('hidden');
        } else {
          compressBtn.classList.add('hidden');
        }
        compressBtn.onclick = () => {
          if (confirm(`Apakah Anda yakin ingin mengompres file film:\n"${item.title}"?\n\nFile hasil kompresi akan menggantikan file asli, sedangkan file asli akan dibackup sebagai "[Backup] ${item.title}".`)) {
            startConversion(item.id, item.title);
            closeModal();
          }
        };
      }
    }

    // Check if backup file exists to display direct delete button (Admin only)
    if (isAdminActive() && deleteBackupBtn) {
      try {
        const checkRes = await fetch(`/api/convert/check-backup/${encodeURIComponent(item.id)}`, {
          headers: {
            'X-Admin-Token': getAdminToken()
          }
        });
        if (checkRes.ok) {
          const checkData = await checkRes.json();
          if (checkData.exists) {
            deleteBackupBtn.classList.remove('hidden');
            deleteBackupBtn.onclick = () => {
              if (confirm(`Apakah Anda yakin ingin menghapus file backup asli untuk "${item.title}"?\n\nTindakan ini aman dilakukan jika hasil konversi/kompresi saat ini sudah berjalan optimal.`)) {
                deleteBackupFile(item.id, item.title);
                deleteBackupBtn.classList.add('hidden');
              }
            };
          }
        }
      } catch (err) {
        console.error('Error checking backup existence:', err);
      }
    }

    if (item.hasSubtitle) {
      subBadge.classList.remove('hidden');
    } else {
      subBadge.classList.add('hidden');
    }

    // Update active subtitle status and Hapus Subtitle button visibility (Admin only)
    const subtitleStatusEl = document.getElementById('modalSubtitleStatus');
    const activeSubLangEl = document.getElementById('modalActiveSubLang');
    if (subtitleStatusEl) {
      if (item.hasSubtitle && isAdminActive()) {
        subtitleStatusEl.style.display = 'flex';
        if (activeSubLangEl) {
          activeSubLangEl.textContent = 'Terpasang';
        }
      } else {
        subtitleStatusEl.style.display = 'none';
      }
    }

    // Load watch progress from SQLite
    let resumeTime = 0;
    try {
      const progressRes = await fetch('/api/progress', {
        headers: {
          'X-Profile-ID': getActiveProfileId()
        }
      });
      if (progressRes.ok) {
        const history = await progressRes.json();
        const saved = history.find(h => h.id === item.id);
        if (saved) resumeTime = saved.time;
      }
    } catch (e) {}

    playBtn.onclick = () => {
      closeModal();
      startVideoPlayback({
        id: item.id,
        title: item.title,
        hasSubtitle: item.hasSubtitle,
        resumeTime: resumeTime
      });
    };
  } else {
    // Series handling
    if (subtitleDropzone) {
      subtitleDropzone.classList.add('hidden');
    }

    episodesSection.classList.remove('hidden');
    playBtn.classList.add('hidden');
    convertBtn.classList.add('hidden');
    subBadge.classList.add('hidden');
    
    // Load seasons select dropdown
    const selector = document.getElementById('seasonSelector');
    selector.innerHTML = '';
    
    item.seasons.forEach((season, index) => {
      const opt = document.createElement('option');
      opt.value = index;
      opt.textContent = season.seasonName;
      selector.appendChild(opt);
    });
    
    loadSeasonEpisodes();
  }

  // Handle Open Folder Location button (Admin only)
  const openFolderBtn = document.getElementById('modalOpenFolderBtn');
  if (isAdminActive() && openFolderBtn) {
    openFolderBtn.classList.remove('hidden');
    if (item.type === 'movie' || item.type === 'song') {
      openFolderBtn.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width: 20px; height: 20px; margin-right: 4px;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
        Buka Folder ${item.type === 'song' ? 'Lagu' : 'Film'}
      `;
      openFolderBtn.onclick = () => {
        openMediaFolderOnServer(item.id, 1);
      };
    } else {
      openFolderBtn.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width: 20px; height: 20px; margin-right: 4px;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
        Buka Folder Series
      `;
      openFolderBtn.onclick = () => {
        let firstEpId = null;
        if (item.seasons && item.seasons.length > 0) {
          for (const season of item.seasons) {
            if (season.episodes && season.episodes.length > 0) {
              firstEpId = season.episodes[0].id;
              break;
            }
          }
        }
        if (firstEpId) {
          openMediaFolderOnServer(firstEpId, 2);
        } else {
          alert('Episode tidak ditemukan untuk menentukan folder series.');
        }
      };
    }
  } else if (openFolderBtn) {
    openFolderBtn.classList.add('hidden');
  }

  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden'; // Lock background scroll
}

// Load season episodes displaying watched progress indicators
async function loadSeasonEpisodes() {
  const selector = document.getElementById('seasonSelector');
  const activeSeasonIndex = parseInt(selector.value, 10);
  
  if (isNaN(activeSeasonIndex) || !activeMedia || !activeMedia.seasons[activeSeasonIndex]) return;
  
  const season = activeMedia.seasons[activeSeasonIndex];
  const listEl = document.getElementById('episodesList');
  listEl.innerHTML = '';
  
  // Fetch watch history to show inline metrics
  let history = [];
  try {
    const progressRes = await fetch('/api/progress', {
      headers: {
        'X-Profile-ID': getActiveProfileId()
      }
    });
    if (progressRes.ok) history = await progressRes.json();
  } catch (e) {}
  
  season.episodes.forEach(ep => {
    const item = document.createElement('div');
    item.className = 'episode-item';
    
    const saved = history.find(h => h.id === ep.id);
    const progressPercent = saved ? Math.floor(saved.percentage) : 0;

    // Subtitle indicator badge
    const subtitleIndicator = ep.hasSubtitle ? `<span class="meta-badge sub-badge">SUB</span>` : '';
    
    // Rating star indicator badge
    const ratingIndicator = ep.rating ? `<span class="meta-badge">⭐ ${parseFloat(ep.rating).toFixed(1)}</span>` : '';

    // Air Date description
    const airDateLabel = ep.airDate ? `<span>Tayang: ${ep.airDate}</span>` : '';
    
    // Add action icon next to episode: Compress if already MP4, Convert if not MP4 (only if admin)
    let actionIcon = '';
    if (isAdminActive()) {
      const isMp4 = ep.ext && ep.ext.toLowerCase() === '.mp4';
      actionIcon = isMp4 
        ? `<button class="job-cancel-btn" onclick="event.stopPropagation(); triggerEpisodeCompression('${ep.id}', '${activeMedia.title} - ${season.seasonName} - Ep ${ep.episodeNumber}', '${ep.title}')" title="Kompres File Episode" style="background: transparent; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 4px; color: #00b894; text-decoration: none; margin-left: 6px; transition: transform 0.2s ease;">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width: 14px; height: 14px;"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7"></path></svg>
           </button>`
        : `<button class="job-cancel-btn" onclick="event.stopPropagation(); triggerEpisodeConversion('${ep.id}', '${activeMedia.title} - ${season.seasonName} - Ep ${ep.episodeNumber}')" title="Convert ke MP4" style="background: transparent; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 4px; color: #ff9f43; text-decoration: none; margin-left: 6px; transition: transform 0.2s ease;">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width: 14px; height: 14px;"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
           </button>`;

      // Append folder button
      actionIcon += `
        <button class="job-cancel-btn" onclick="event.stopPropagation(); openMediaFolderOnServer('${ep.id}', 1)" title="Buka Folder Episode (Season) di File Explorer" style="background: transparent; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 4px; color: #3b82f6; text-decoration: none; margin-left: 6px; transition: transform 0.2s ease;">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width: 14px; height: 14px;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
        </button>
      `;
    }

    // Episode still screenshot preview frame
    let thumbnailStyle = '';
    let thumbnailContent = '';
    if (ep.stillPath) {
      thumbnailStyle = `background-image: url('${ep.stillPath}');`;
    } else if (activeMedia.backdrop) {
      thumbnailStyle = `background-image: url('${activeMedia.backdrop}');`;
    } else {
      thumbnailContent = `<div class="episode-still-fallback">${ep.episodeNumber}</div>`;
    }

    // Inline watch progress indicator bar directly under thumbnail frame
    const progressFillBar = saved 
      ? `<div style="position: absolute; bottom: 0; left: 0; right: 0; height: 4px; background: rgba(255,255,255,0.25);"><div style="height: 100%; width: ${progressPercent}%; background: var(--primary-color);"></div></div>`
      : '';

    item.innerHTML = `
      <div class="episode-thumbnail-container">
        <div class="episode-thumbnail" style="${thumbnailStyle}">
          ${thumbnailContent}
        </div>
        <div class="episode-play-overlay">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </svg>
        </div>
        ${progressFillBar}
      </div>
      <div class="episode-content">
        <div class="episode-title-row">
          <div class="episode-title-text" title="${ep.title}">${ep.episodeNumber}. ${ep.title}</div>
          <div style="font-size: 12px; font-weight: 700; color: #fff; margin-left: auto;">${ep.size}</div>
          ${actionIcon}
        </div>
        <p class="episode-overview-text">${ep.overview || 'Tidak ada deskripsi cerita tersedia untuk episode ini.'}</p>
        <div class="episode-meta-row">
          ${ratingIndicator}
          ${subtitleIndicator}
          ${airDateLabel}
        </div>
      </div>
    `;
    
    item.onclick = () => {
      closeModal();
      
      startVideoPlayback({
        id: ep.id,
        title: `${activeMedia.title} - ${season.seasonName} - Ep ${ep.episodeNumber}`,
        hasSubtitle: ep.hasSubtitle,
        resumeTime: saved ? saved.time : 0,
        // Metadata for TV show mapping
        isSeries: true,
        seriesName: activeMedia.title,
        seasonName: season.seasonName,
        episodeNumber: ep.episodeNumber
      });
    };

    // TV Episode Subtitle Drag & Drop Upload (Admin only)
    if (isAdminActive()) {
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      item.addEventListener('dragenter', (e) => {
        e.preventDefault();
        e.stopPropagation();
        item.classList.add('drag-over');
      });
      item.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        item.classList.remove('drag-over');
      });
      item.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        item.classList.remove('drag-over');
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
          const file = files[0];
          await uploadSubtitleForMedia(ep.id, file);
          
          // Re-load season episodes and sync library dynamically
          loadSeasonEpisodes();
          fetchMediaLibrary();
        }
      });
    }
    
    listEl.appendChild(item);
  });
}

function closeModal() {
  document.getElementById('detailsModal').classList.add('hidden');
  document.body.style.overflow = ''; // Unlock scrolling
}

// Shelf Horizontal Scroll Helper
function scrollShelf(btn, direction) {
  const wrapper = btn.closest('.shelf-wrapper');
  const row = wrapper.querySelector('.shelf-row');
  const cardWidth = row.querySelector('.media-card')?.offsetWidth || 200;
  const scrollAmount = cardWidth * 3 * direction;
  
  row.scrollBy({
    left: scrollAmount,
    behavior: 'smooth'
  });
}

// Search bar filtering
function handleSearch() {
  renderMediaLists();
}

// Empty browsing state layout toggle
function showEmptyState(show, text = '') {
  const el = document.getElementById('emptyState');
  const textEl = document.getElementById('emptyStateText');
  
  if (show) {
    textEl.textContent = text;
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

// Category filter tabs
function filterCategory(type) {
  // Update nav UI
  const navs = document.querySelectorAll('.nav-links a');
  navs.forEach(nav => nav.classList.remove('active'));
  
  // Highlight active link robustly
  const activeLink = Array.from(navs).find(nav => {
    const onclickAttr = nav.getAttribute('onclick') || '';
    return onclickAttr.includes(`'${type}'`);
  });
  if (activeLink) activeLink.classList.add('active');
  
  const moviesShelf = document.getElementById('moviesShelf');
  const seriesShelf = document.getElementById('seriesShelf');
  const songsShelf = document.getElementById('songsShelf');
  const continueShelf = document.getElementById('continueWatchingShelf');
  
  const moviesRow = document.getElementById('moviesRow');
  const seriesRow = document.getElementById('seriesRow');
  const songsRow = document.getElementById('songsRow');
  
  const moviesFilterBar = document.getElementById('moviesFilterBar');
  const seriesFilterBar = document.getElementById('seriesFilterBar');
  
  // Helper to toggle wrapper scroll buttons visibility
  const toggleScrollButtons = (rowElement, show) => {
    if (!rowElement) return;
    const wrapper = rowElement.closest('.shelf-wrapper');
    if (!wrapper) return;
    const buttons = wrapper.querySelectorAll('.scroll-btn');
    buttons.forEach(btn => {
      btn.style.display = show ? '' : 'none';
    });
  };
  
  if (type === 'movies') {
    if (moviesShelf) moviesShelf.classList.remove('hidden');
    if (seriesShelf) seriesShelf.classList.add('hidden');
    if (songsShelf) songsShelf.classList.add('hidden');
    if (continueShelf) continueShelf.classList.add('hidden');
    
    if (moviesRow) {
      moviesRow.className = 'shelf-grid';
      toggleScrollButtons(moviesRow, false);
    }
    
    if (moviesFilterBar) moviesFilterBar.classList.remove('hidden');
    if (seriesFilterBar) seriesFilterBar.classList.add('hidden');
    
    renderMediaLists();
  } else if (type === 'series') {
    if (moviesShelf) moviesShelf.classList.add('hidden');
    if (seriesShelf) seriesShelf.classList.remove('hidden');
    if (songsShelf) songsShelf.classList.add('hidden');
    if (continueShelf) continueShelf.classList.add('hidden');
    
    if (seriesRow) {
      seriesRow.className = 'shelf-grid';
      toggleScrollButtons(seriesRow, false);
    }
    
    if (moviesFilterBar) moviesFilterBar.classList.add('hidden');
    if (seriesFilterBar) seriesFilterBar.classList.remove('hidden');
    
    renderMediaLists();
  } else if (type === 'songs') {
    if (moviesShelf) moviesShelf.classList.add('hidden');
    if (seriesShelf) seriesShelf.classList.add('hidden');
    if (songsShelf) songsShelf.classList.remove('hidden');
    if (continueShelf) continueShelf.classList.add('hidden');
    
    if (songsRow) {
      songsRow.className = 'shelf-grid';
      toggleScrollButtons(songsRow, false);
    }
    
    if (moviesFilterBar) moviesFilterBar.classList.add('hidden');
    if (seriesFilterBar) seriesFilterBar.classList.add('hidden');
    
    renderMediaLists();
  } else {
    // All Beranda
    if (moviesShelf) moviesShelf.classList.remove('hidden');
    if (seriesShelf) seriesShelf.classList.remove('hidden');
    if (songsShelf) songsShelf.classList.remove('hidden');
    if (continueShelf) continueShelf.classList.remove('hidden');
    
    if (moviesRow) {
      moviesRow.className = 'shelf-row';
      toggleScrollButtons(moviesRow, true);
    }
    if (seriesRow) {
      seriesRow.className = 'shelf-row';
      toggleScrollButtons(seriesRow, true);
    }
    if (songsRow) {
      songsRow.className = 'shelf-row';
      toggleScrollButtons(songsRow, true);
    }
    
    if (moviesFilterBar) moviesFilterBar.classList.add('hidden');
    if (seriesFilterBar) seriesFilterBar.classList.add('hidden');
    
    if (document.getElementById('movieGenreFilter')) document.getElementById('movieGenreFilter').value = 'all';
    if (document.getElementById('movieYearFilter')) document.getElementById('movieYearFilter').value = 'all';
    if (document.getElementById('movieSortFilter')) document.getElementById('movieSortFilter').value = 'title-asc';
    if (document.getElementById('seriesGenreFilter')) document.getElementById('seriesGenreFilter').value = 'all';
    if (document.getElementById('seriesYearFilter')) document.getElementById('seriesYearFilter').value = 'all';
    if (document.getElementById('seriesSortFilter')) document.getElementById('seriesSortFilter').value = 'title-asc';
    
    renderMediaLists();
    renderContinueWatching();
  }
}

/* ==========================================================================
   CUSTOM FULLSCREEN PLAYER CONTROLS IMPLEMENTATION
   ========================================================================== */
let currentVideoMetadata = null;
let controlsTimeout = null;

function initPlayerEventListeners() {
  const video = document.getElementById('mainVideoPlayer');
  const timelineContainer = document.getElementById('timelineContainer');
  const player = document.getElementById('videoPlayerOverlay');

  // Video playback time & progress events
  video.addEventListener('timeupdate', updatePlayerProgress);
  video.addEventListener('loadedmetadata', () => {
    document.getElementById('durationTime').textContent = formatTime(video.duration);
    hideLoader();
  });
  
  video.addEventListener('waiting', showLoader);
  video.addEventListener('playing', hideLoader);
  video.addEventListener('seeking', showLoader);
  video.addEventListener('seeked', hideLoader);
  video.addEventListener('canplay', hideLoader);

  // Buffer bar calculations
  video.addEventListener('progress', () => {
    if (video.buffered.length > 0) {
      const bufferedEnd = video.buffered.end(video.buffered.length - 1);
      const duration = video.duration;
      if (duration > 0) {
        document.getElementById('bufferBar').style.width = (bufferedEnd / duration) * 100 + "%";
      }
    }
  });

  // Track state progress every 5 seconds to localStorage
  video.addEventListener('play', () => {
    progressInterval = setInterval(saveWatchProgress, 5000);
  });
  video.addEventListener('pause', () => {
    clearInterval(progressInterval);
    saveWatchProgress(); // one final sync
  });

  // Video playback error handler
  video.addEventListener('error', handleVideoPlaybackError);

  // Seekable click handler on timeline
  timelineContainer.addEventListener('click', (e) => {
    const rect = timelineContainer.getBoundingClientRect();
    const pos = (e.clientX - rect.left) / rect.width;
    video.currentTime = pos * video.duration;
  });

  // Hovering mouse triggers visual controls reveal
  player.addEventListener('mousemove', triggerControlsActive);
  player.addEventListener('click', (e) => {
    // If click center player, toggle play, otherwise reveal controls
    if (e.target.id === 'mainVideoPlayer' || e.target.id === 'videoPlayerOverlay') {
      const controlsContainer = document.getElementById('playerControls');
      const isControlsActive = controlsContainer && controlsContainer.classList.contains('active');
      
      if (!isControlsActive) {
        // First tap: only reveal controls bar
        triggerControlsActive();
      } else {
        // Second tap (while controls are already visible): toggle play/pause
        togglePlay();
      }
    }
  });

  // Keyboard shortcut bounds
  document.addEventListener('keydown', handleKeyboardShortcuts);
}

// Handler for video load errors
function handleVideoPlaybackError() {
  const video = document.getElementById('mainVideoPlayer');
  const errorOverlay = document.getElementById('playerErrorOverlay');
  const errorText = document.getElementById('playerErrorText');
  const error = video.error;

  let message = "Terjadi kesalahan yang tidak diketahui saat memuat video di perangkat ini.";

  if (error) {
    switch (error.code) {
      case error.MEDIA_ERR_ABORTED:
        message = "Pemutaran video dibatalkan oleh pengguna.";
        break;
      case error.MEDIA_ERR_NETWORK:
        message = "Kesalahan jaringan terdeteksi. Koneksi Wi-Fi Anda mungkin terputus saat mengunduh data video.";
        break;
      case error.MEDIA_ERR_DECODE:
        message = "Gagal mendekode video. File video Anda mungkin rusak atau menggunakan format codec yang tidak didukung oleh pemutar sistem.";
        break;
      case error.MEDIA_ERR_SRC_NOT_SUPPORTED:
        message = `Format video (.mkv, .avi) atau format codec video/audio ini <b>TIDAK didukung secara native</b> oleh browser di HP/perangkat ini.<br><br>💡 <b>Solusi Utama:</b> Untuk dukungan maksimal tanpa kendala di HP, Tablet (iPad/Android), dan TV, silakan konversi video Anda ke format <b>.mp4 (dengan codec video H.264 dan codec audio AAC)</b> menggunakan aplikasi gratis seperti Handbrake.`;
        break;
    }
  }

  errorText.innerHTML = message;
  errorOverlay.classList.remove('hidden');
  hideLoader();
}

function handleKeyboardShortcuts(e) {
  const player = document.getElementById('videoPlayerOverlay');
  if (player.classList.contains('hidden')) return; // ignore if browsing
  
  const video = document.getElementById('mainVideoPlayer');
  
  if (e.code === 'Space') {
    e.preventDefault();
    togglePlay();
  } else if (e.code === 'ArrowRight') {
    e.preventDefault();
    skipVideo(10);
    showPlayerFeedback('⏩', 'Mundur 10 Detik' ? 'Maju 10 Detik' : ''); // Maju 10s feedback
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault();
    skipVideo(-10);
    showPlayerFeedback('⏪', 'Mundur 10 Detik'); // Mundur 10s feedback
  } else if (e.code === 'ArrowUp') {
    e.preventDefault();
    const newVal = Math.min(1, video.volume + 0.05);
    setVolume(newVal);
    showPlayerFeedback('🔊', 'Volume ' + Math.round(newVal * 100) + '%');
  } else if (e.code === 'ArrowDown') {
    e.preventDefault();
    const newVal = Math.max(0, video.volume - 0.05);
    setVolume(newVal);
    showPlayerFeedback('🔉', 'Volume ' + Math.round(newVal * 100) + '%');
  } else if (e.code === 'Escape') {
    e.preventDefault();
    closeVideoPlayer();
  } else if (e.code === 'KeyF') {
    e.preventDefault();
    toggleFullscreen();
    // Use timeout to let browser state update first
    setTimeout(() => {
      showPlayerFeedback(document.fullscreenElement ? '🗖' : '🗗', document.fullscreenElement ? 'Layar Penuh' : 'Keluar Layar Penuh');
    }, 100);
  }
}

// Start player playback
function startVideoPlayback(meta) {
  currentVideoMetadata = meta;
  
  // Hide error overlay initially
  document.getElementById('playerErrorOverlay').classList.add('hidden');
  
  const overlay = document.getElementById('videoPlayerOverlay');
  const video = document.getElementById('mainVideoPlayer');
  const subTrack = document.getElementById('playerSubtitleTrack');
  const titleBar = document.getElementById('playerMediaTitle');
  const subBtn = document.getElementById('playerSubBtn');
  
  titleBar.textContent = meta.title;
  
  // Extract file extension from hex ID if not explicitly passed
  let ext = meta.ext;
  if (!ext && meta.id) {
    try {
      let decoded = '';
      for (let i = 0; i < meta.id.length; i += 2) {
        decoded += String.fromCharCode(parseInt(meta.id.substr(i, 2), 16));
      }
      const lastDot = decoded.lastIndexOf('.');
      if (lastDot !== -1) {
        ext = decoded.substring(lastDot);
      }
    } catch (e) {
      console.error('Error decoding file ID for extension extraction:', e);
    }
  }

  const isMp4 = ext && ext.toLowerCase() === '.mp4';
  
  // Set source URL: MP4 plays directly, other formats transcode on-the-fly using Ffmpeg
  if (isMp4) {
    video.src = `/api/stream/${meta.id}`;
  } else {
    video.src = `/api/stream/transcode/${meta.id}`;
  }
  
  // Subtitles handling - Recreate track element to force browser to completely reload and parse the WebVTT subtitle
  const existingTrack = document.getElementById('playerSubtitleTrack');
  if (existingTrack) {
    existingTrack.remove();
  }

  if (meta.hasSubtitle) {
    const newTrack = document.createElement('track');
    newTrack.id = 'playerSubtitleTrack';
    newTrack.kind = 'subtitles';
    newTrack.srclang = 'id';
    newTrack.label = 'Bahasa Indonesia';
    newTrack.src = `/api/subtitle/${meta.id}?t=${Date.now()}`;
    newTrack.default = true;
    
    video.appendChild(newTrack);
    
    // Force showing mode after a brief timeout so the browser registers the track element
    setTimeout(() => {
      newTrack.track.mode = 'showing';
    }, 50);

    subBtn.classList.remove('hidden');
    subBtn.style.opacity = '1';
    subBtn.style.color = 'var(--primary-color)';
  } else {
    subBtn.classList.add('hidden');
  }

  // Open overlay
  overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  // Volume setup
  const volumeSlider = document.getElementById('volumeSlider');
  setVolume(volumeSlider ? volumeSlider.value : 1);

  // Restore watch progress
  video.load();
  video.currentTime = meta.resumeTime || 0;
  
  // Trigger playback
  video.play().catch(e => {
    console.log('Autoplay blocked, showing center play', e);
  });
  
  updatePlayButtonUI(true);
  triggerControlsActive();
}

function closeVideoPlayer() {
  const overlay = document.getElementById('videoPlayerOverlay');
  const video = document.getElementById('mainVideoPlayer');
  
  clearInterval(progressInterval);
  saveWatchProgress(); // save position final

  video.pause();
  video.src = ''; // disconnect stream
  
  overlay.classList.add('hidden');
  document.body.style.overflow = '';
  
  // Reset speed modifiers
  setPlaySpeed(1.0);
  
  // Re-render shelf layouts to capture new "Continue Watching" progress updates
  renderContinueWatching();
}

// Media Play/Pause toggle
function togglePlay() {
  const video = document.getElementById('mainVideoPlayer');
  if (video.paused) {
    video.play();
    updatePlayButtonUI(true);
    showPlayerFeedback('▶️', 'Putar');
  } else {
    video.pause();
    updatePlayButtonUI(false);
    showPlayerFeedback('⏸️', 'Jeda');
  }
  triggerControlsActive();
}

function updatePlayButtonUI(isPlaying) {
  const playIcon = document.getElementById('playIcon');
  const pauseIcon = document.getElementById('pauseIcon');
  const centerBtn = document.getElementById('centerPlayButton');
  
  if (isPlaying) {
    playIcon.classList.add('hidden');
    pauseIcon.classList.remove('hidden');
    centerBtn.style.transform = 'translate(-50%, -50%) scale(0)';
    centerBtn.style.opacity = '0';
  } else {
    playIcon.classList.remove('hidden');
    pauseIcon.classList.add('hidden');
    centerBtn.style.transform = 'translate(-50%, -50%) scale(1)';
    centerBtn.style.opacity = '1';
  }
}

// Sync timeline slider elements
function updatePlayerProgress() {
  const video = document.getElementById('mainVideoPlayer');
  const progressBar = document.getElementById('progressBar');
  const scrubHandle = document.getElementById('scrubHandle');
  const currentEl = document.getElementById('currentTime');
  
  if (video.duration) {
    const percentage = (video.currentTime / video.duration) * 100;
    progressBar.style.width = percentage + "%";
    scrubHandle.style.left = percentage + "%";
    currentEl.textContent = formatTime(video.currentTime);
  }
}

// Skip interval helper
function skipVideo(seconds) {
  const video = document.getElementById('mainVideoPlayer');
  video.currentTime += seconds;
  triggerControlsActive();
}

// Volume slider handling
function setVolume(val) {
  const video = document.getElementById('mainVideoPlayer');
  const volHighIcon = document.getElementById('volHighIcon');
  const volMuteIcon = document.getElementById('volMuteIcon');
  const volumeSlider = document.getElementById('volumeSlider');
  
  video.volume = val;
  video.muted = (val === "0" || val === 0);
  
  if (volumeSlider) {
    const percentage = val * 100;
    volumeSlider.style.background = `linear-gradient(to right, var(--primary-color) ${percentage}%, rgba(255, 255, 255, 0.4) ${percentage}%)`;
    volumeSlider.value = val;
  }
  
  if (video.muted) {
    volHighIcon.classList.add('hidden');
    volMuteIcon.classList.remove('hidden');
  } else {
    volHighIcon.classList.remove('hidden');
    volMuteIcon.classList.add('hidden');
  }
  triggerControlsActive();
}

function toggleMute() {
  const video = document.getElementById('mainVideoPlayer');
  const volumeSlider = document.getElementById('volumeSlider');
  
  if (video.muted) {
    video.muted = false;
    video.volume = volumeSlider.value || 1;
    setVolume(video.volume);
  } else {
    video.muted = true;
    setVolume(0);
  }
}

// Playback Speed dropdown controllers
function toggleSpeedMenu() {
  document.getElementById('speedMenu').classList.toggle('hidden');
  triggerControlsActive();
}

function setPlaySpeed(speed) {
  const video = document.getElementById('mainVideoPlayer');
  const speedBtn = document.getElementById('speedBtn');
  
  video.playbackRate = speed;
  speedBtn.textContent = speed === 1.0 ? '1.0x' : speed + 'x';
  
  // Highlight active speeds in popup menu
  const options = document.querySelectorAll('.speed-option');
  options.forEach(opt => {
    if (parseFloat(opt.textContent) === speed || (speed === 1.0 && opt.textContent === 'Normal')) {
      opt.classList.add('active');
    } else {
      opt.classList.remove('active');
    }
  });
  
  document.getElementById('speedMenu').classList.add('hidden');
}

// Subtitles visibility toggles
function toggleSubtitles() {
  const video = document.getElementById('mainVideoPlayer');
  const subTrack = document.getElementById('playerSubtitleTrack');
  const subBtn = document.getElementById('playerSubBtn');
  
  if (subTrack && subTrack.track) {
    if (subTrack.track.mode === 'showing') {
      subTrack.track.mode = 'disabled';
      subBtn.style.color = '#777';
    } else {
      subTrack.track.mode = 'showing';
      subBtn.style.color = 'var(--primary-color)';
    }
  }
  triggerControlsActive();
}

// Picture in Picture controls
async function togglePictureInPicture() {
  const video = document.getElementById('mainVideoPlayer');
  try {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else {
      await video.requestPictureInPicture();
    }
  } catch (error) {
    console.error('Picture-in-Picture failed:', error);
  }
}

// Immersive browser Fullscreen APIs
function toggleFullscreen() {
  const overlay = document.getElementById('videoPlayerOverlay');
  
  if (!document.fullscreenElement) {
    if (overlay.requestFullscreen) {
      overlay.requestFullscreen();
    } else if (overlay.webkitRequestFullscreen) {
      overlay.webkitRequestFullscreen(); // Safari support
    } else if (overlay.msRequestFullscreen) {
      overlay.msRequestFullscreen();
    }
  } else {
    if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  }
}

// Control Bar visibility handlers (reveals on mouse hover, fades after 3 seconds)
function triggerControlsActive() {
  const container = document.getElementById('playerControls');
  container.classList.add('active');
  
  // Hide cursor during full video streaming
  document.getElementById('videoPlayerOverlay').style.cursor = 'default';
  
  clearTimeout(controlsTimeout);
  controlsTimeout = setTimeout(() => {
    const video = document.getElementById('mainVideoPlayer');
    if (!video.paused) {
      container.classList.remove('active');
      document.getElementById('videoPlayerOverlay').style.cursor = 'none';
      document.getElementById('speedMenu').classList.add('hidden');
    }
  }, 3000);
}

// Format Seconds into standard 00:00 or 00:00:00
function formatTime(seconds) {
  if (isNaN(seconds)) return "00:00";
  
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds - (hrs * 3600)) / 60);
  const secs = Math.floor(seconds - (hrs * 3600) - (mins * 60));

  const formatNum = (num) => num.toString().padStart(2, '0');

  if (hrs > 0) {
    return `${formatNum(hrs)}:${formatNum(mins)}:${formatNum(secs)}`;
  }
  return `${formatNum(mins)}:${formatNum(secs)}`;
}

// Save watching progress into SQLite Database (Sync timelines cross-device)
async function saveWatchProgress() {
  const video = document.getElementById('mainVideoPlayer');
  if (!video || !currentVideoMetadata || !video.duration) return;

  const percentage = (video.currentTime / video.duration) * 100;
  
  try {
    await fetch('/api/progress', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Profile-ID': getActiveProfileId()
      },
      body: JSON.stringify({
        id: currentVideoMetadata.id,
        title: currentVideoMetadata.title,
        time: video.currentTime,
        duration: video.duration,
        percentage: percentage,
        isSeries: currentVideoMetadata.isSeries || false,
        seriesName: currentVideoMetadata.seriesName || null,
        seasonName: currentVideoMetadata.seasonName || null,
        episodeNumber: currentVideoMetadata.episodeNumber || null,
        hasSubtitle: currentVideoMetadata.hasSubtitle || false
      })
    });
  } catch (err) {
    console.error('Failed to sync watch progress to server:', err);
  }
}

// Simple dynamic loading screen overlays
function showLoader() {
  const spinner = document.getElementById('playerBufferingSpinner');
  if (spinner) spinner.classList.remove('hidden');
}

function hideLoader() {
  const spinner = document.getElementById('playerBufferingSpinner');
  if (spinner) spinner.classList.add('hidden');
}

/* ==========================================================================
   CONVERSION DRAWER & CRAWLER SCHEDULERS
   ========================================================================== */
let isDrawerOpen = false;
let activeConversionCount = 0;

function toggleConversionDrawer() {
  const drawer = document.getElementById('conversionDrawer');
  isDrawerOpen = !isDrawerOpen;
  drawer.classList.toggle('hidden', !isDrawerOpen);
}

async function startConversion(id, title) {
  try {
    const res = await fetch(`/api/convert/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });
    if (res.ok) {
      sessionQueuedJobs.add(id); // Track this job as initiated in the current session
      // Toggle conversion drawer visible to show progress
      isDrawerOpen = false;
      toggleConversionDrawer();
      pollConversionStatus();
    } else {
      const errText = await res.text();
      alert(`Gagal memulai konversi: ${errText}`);
    }
  } catch (err) {
    console.error('Error starting transcode:', err);
    alert('Koneksi ke server terputus.');
  }
}

async function cancelConversion(id) {
  try {
    const res = await fetch(`/api/convert/cancel/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });
    if (res.ok) {
      pollConversionStatus();
    }
  } catch (err) {
    console.error('Error cancelling transcode:', err);
  }
}

async function pollConversionStatus() {
  const monitor = document.getElementById('conversionMonitor');
  const body = document.getElementById('conversionDrawerBody');
  
  try {
    const res = await fetch('/api/convert/status');
    if (!res.ok) return;
    const jobs = await res.json();
    
    if (jobs.length === 0) {
      monitor.classList.add('hidden');
      return;
    }
    
    // Check if any job is active (converting or pending)
    const activeJobs = jobs.filter(j => j.status === 'converting' || j.status === 'pending');
    activeConversionCount = activeJobs.length;
    
    // Show monitor icon
    monitor.classList.remove('hidden');
    
    // Animate sync icon if converting
    const syncIcon = monitor.querySelector('.sync-icon');
    const pulse = monitor.querySelector('.pulse-indicator');
    if (activeConversionCount > 0) {
      syncIcon.classList.add('animate-spin');
      pulse.classList.remove('hidden');
    } else {
      syncIcon.classList.remove('animate-spin');
      pulse.classList.add('hidden');
    }
    
    // Render list inside drawer
    body.innerHTML = '';
    
    jobs.forEach(job => {
      const item = document.createElement('div');
      item.className = `job-item status-${job.status}`;
      
      const isConverting = job.status === 'converting' || job.status === 'pending';
      let actionBtn = '';
      if (isConverting) {
        actionBtn = `<button class="job-cancel-btn" onclick="cancelConversion('${job.id}')">Batal</button>`;
      } else if (job.status === 'completed' && isAdminActive()) {
        const hasNoBackup = job.error_message && job.error_message.includes('Dipertahankan berkas asli');
        if (!hasNoBackup) {
          actionBtn = `<button class="job-cancel-btn" style="background-color: #d63031; border-color: #d63031; color: #fff; margin-left: 6px;" onclick="event.stopPropagation(); deleteBackupFile('${job.id}', '${job.title.replace(/'/g, "\\\'")}')">Hapus Backup</button>`;
        }
      }
        
      const errorMsg = job.error_message ? `<div class="job-error-msg">${job.error_message}</div>` : '';
      
      let statusLabel = 'Antrean';
      if (job.status === 'converting') statusLabel = `${job.progress}%`;
      if (job.status === 'completed') statusLabel = 'Selesai';
      if (job.status === 'failed') statusLabel = 'Gagal';
      
      item.innerHTML = `
        <div class="job-info-row">
          <span class="job-title" title="${job.title}">${job.title}</span>
          <span class="job-status-badge status-${job.status}">${statusLabel}</span>
        </div>
        <div class="job-progress-bg">
          <div class="job-progress-fill" style="width: ${job.progress}%;"></div>
        </div>
        <div class="job-info-row" style="margin-top: 4px;">
          <span style="color: var(--text-muted); font-size: 10px;">${new Date(job.timestamp).toLocaleTimeString()}</span>
          ${actionBtn}
        </div>
        ${errorMsg}
      `;
      body.appendChild(item);
    });
    
    // If a job just completed, refresh the main library automatically to reveal the new playable video file!
    const hasJustCompleted = jobs.some(j => j.status === 'completed' && (Date.now() - j.timestamp) < 5000);
    if (hasJustCompleted && activeConversionCount === 0) {
      fetchMediaLibrary();
    }

    // Check if any active session queued jobs just completed to show backup delete prompt
    jobs.forEach(job => {
      if (job.status === 'completed' && sessionQueuedJobs.has(job.id) && !promptedJobs.has(job.id)) {
        promptedJobs.add(job.id);
        sessionQueuedJobs.delete(job.id);
        
        // Trigger a friendly prompt after a short delay
        setTimeout(() => {
          // If the original file was already smaller and kept, no backup file was created!
          if (job.error_message && job.error_message.includes('Dipertahankan berkas asli')) {
            alert(`🎉 Kompresi "${job.title}" selesai!\n\nBerkas asli dipertahankan karena sudah sangat optimal (lebih kecil dari hasil kompresi).`);
            return;
          }
          
          const wantToDelete = confirm(`🎉 Kompresi "${job.title}" selesai dengan sukses!\n\nApakah Anda ingin HAPUS file backup asli sekarang untuk langsung menghemat ruang penyimpanan secara instan?`);
          if (wantToDelete) {
            deleteBackupFile(job.id, job.title);
          }
        }, 800);
      }
    });
  } catch (err) {
    console.error('Error polling transcode status:', err);
  } finally {
    // Reschedule next poll dynamically: 1 second when encoding, 4 seconds when idle
    clearTimeout(pollTimeout);
    pollTimeout = setTimeout(pollConversionStatus, activeConversionCount > 0 ? 1000 : 4000);
  }
}

/* ==========================================================================
   SETTINGS WINDOW INTERFACES & CONFIG CRUD TRIGGERS
   ========================================================================== */
let isSettingsOpen = false;

function toggleSettingsModal() {
  const modal = document.getElementById('settingsModal');
  isSettingsOpen = !isSettingsOpen;
  modal.classList.toggle('hidden', !isSettingsOpen);
  
  if (isSettingsOpen) {
    document.body.style.overflow = 'hidden';
    loadSettings();
  } else {
    document.body.style.overflow = '';
    // Hide error if closed
    document.getElementById('settingsPathError').classList.add('hidden');
    document.getElementById('newMediaPathInput').value = '';
  }
}

async function openSystemFolder(folderPath) {
  if (!folderPath) return;
  try {
    const res = await fetch('/api/server/open-folder', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      },
      body: JSON.stringify({ folderPath })
    });
    if (!res.ok) {
      const errText = await res.text();
      alert(`Gagal membuka folder: ${errText}`);
    }
  } catch (err) {
    console.error('Error opening system folder:', err);
    alert('Gagal menghubungi server.');
  }
}

async function openConvertedFolder() {
  const pathInput = document.getElementById('settingsConvertedPath');
  let folderPath = pathInput ? pathInput.value.trim() : '';
  
  if (!folderPath) {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const data = await res.json();
        if (data.mediaPaths && data.mediaPaths.length > 0) {
          folderPath = data.mediaPaths[0] + '/converted';
        }
      }
    } catch (e) {}
  }
  
  if (!folderPath) {
    alert('Belum ada folder media terdaftar.');
    return;
  }
  
  openSystemFolder(folderPath);
}

async function openFirstMediaFolder() {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const data = await res.json();
      if (data.mediaPaths && data.mediaPaths.length > 0) {
        openSystemFolder(data.mediaPaths[0]);
      } else {
        alert('Belum ada folder media terdaftar.');
      }
    }
  } catch (e) {
    console.error(e);
  }
}

async function loadSettings() {
  const listEl = document.getElementById('settingsPathsList');
  const storageListEl = document.getElementById('settingsStorageList');
  
  listEl.innerHTML = '<div style="color: var(--text-muted); font-size: 13px;">Memuat folder...</div>';
  if (storageListEl) {
    storageListEl.innerHTML = '<div style="color: var(--text-muted); font-size: 13px;">Memuat informasi penyimpanan...</div>';
  }
  
  try {
    const res = await fetch('/api/config');
    if (!res.ok) throw new Error('Failed to load config');
    const data = await res.json();
    
    // Set current compression level selection
    if (document.getElementById('settingsCompression')) {
      document.getElementById('settingsCompression').value = data.compressionLevel || 'normal';
    }

    // Set current hardware acceleration selection
    if (document.getElementById('settingsHardwareAccel')) {
      document.getElementById('settingsHardwareAccel').value = data.useHardwareAcceleration === true ? 'true' : 'false';
    }

    // Set current converted path input value
    if (document.getElementById('settingsConvertedPath')) {
      document.getElementById('settingsConvertedPath').value = data.convertedPath || '';
    }

    // Set current SubSource API Key input value
    if (document.getElementById('settingsSubsourceApiKey')) {
      document.getElementById('settingsSubsourceApiKey').value = data.subsourceApiKey || '';
    }
    
    listEl.innerHTML = '';
    if (data.mediaPaths.length === 0) {
      listEl.innerHTML = '<div style="color: var(--text-muted); font-size: 13px;">Belum ada folder media terdaftar.</div>';
    } else {
      data.mediaPaths.forEach(p => {
        const item = document.createElement('div');
        item.className = 'settings-path-item';
        item.innerHTML = `
          <span style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${p}">${p}</span>
          <div style="display: flex; gap: 8px; align-items: center;">
            <button class="shortcut-btn scan-btn" onclick="openSystemFolder('${p.replace(/\\/g, '\\\\')}')" title="Buka Folder di File Explorer" style="padding: 4px 8px; font-size: 11px; margin: 0; display: flex; align-items: center; gap: 4px;">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              </svg>
              Buka
            </button>
            <button class="settings-path-delete-btn" onclick="removeMediaPath('${p.replace(/\\/g, '\\\\')}')" title="Hapus folder" style="margin: 0; width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; font-size: 14px;">×</button>
          </div>
        `;
        listEl.appendChild(item);
      });
    }

    // Fetch and display active drives storage space info
    if (storageListEl) {
      fetch('/api/admin/storage', {
        headers: {
          'X-Admin-Token': getAdminToken()
        }
      })
      .then(r => {
        if (!r.ok) throw new Error('Gagal memuat info storage');
        return r.json();
      })
      .then(drives => {
        storageListEl.innerHTML = '';
        if (!drives || drives.length === 0) {
          storageListEl.innerHTML = '<div style="color: var(--text-muted); font-size: 13px;">Tidak dapat mengambil informasi drive.</div>';
          return;
        }

        const formatBytes = (bytes) => {
          if (bytes === undefined || bytes === null || isNaN(bytes)) return '0 Bytes';
          if (bytes === 0) return '0 Bytes';
          const k = 1024;
          const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
          const i = Math.floor(Math.log(bytes) / Math.log(k));
          return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
        };

        drives.forEach(drv => {
          const mediaUsed = typeof drv.mediaUsed === 'number' ? drv.mediaUsed : 0;
          const totalUsedPercent = Math.min(100, Math.max(0, Math.round((drv.used / drv.size) * 100)));
          const mediaUsedPercent = Math.min(100, Math.max(0, Math.round((mediaUsed / drv.size) * 100)));
          const otherUsedSpace = Math.max(0, drv.used - mediaUsed);
          
          const driveItemHtml = `
            <div class="storage-drive-item" style="background: rgba(255, 255, 255, 0.02); border: 1px solid var(--border-color); border-radius: 8px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px;">
                <span style="font-weight: 700; color: #fff; font-size: 14px;">
                  Drive ${drv.drive} ${drv.name ? `(${drv.name})` : ''}
                </span>
                <span style="font-size: 12px; color: var(--text-muted);">
                  ${formatBytes(drv.free)} Tersedia (dari ${formatBytes(drv.size)})
                </span>
              </div>
              
              <!-- Premium Dual Progress Bar -->
              <div style="width: 100%; height: 8px; background: rgba(255, 255, 255, 0.08); border-radius: 4px; position: relative; overflow: hidden; margin: 4px 0;">
                <!-- Total Used space on drive (dim gray background) -->
                <div style="position: absolute; left: 0; top: 0; height: 100%; width: ${totalUsedPercent}%; background: rgba(255, 255, 255, 0.2); border-radius: 4px;"></div>
                <!-- Media space on drive (bright brand Netflix red) -->
                <div style="position: absolute; left: 0; top: 0; height: 100%; width: ${mediaUsedPercent}%; background: var(--primary-color); border-radius: 4px; box-shadow: 0 0 8px rgba(229, 9, 20, 0.5);"></div>
              </div>
              
              <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted); flex-wrap: wrap; gap: 8px; margin-top: 2px;">
                <span style="display: flex; align-items: center; gap: 4px;">
                  <span style="display: inline-block; width: 8px; height: 8px; background: var(--primary-color); border-radius: 50%;"></span>
                  Media Anda: <b style="color: #fff;">${formatBytes(mediaUsed)}</b> (${mediaUsedPercent}% dari disk)
                </span>
                <span style="display: flex; align-items: center; gap: 4px;">
                  <span style="display: inline-block; width: 8px; height: 8px; background: rgba(255, 255, 255, 0.35); border-radius: 50%;"></span>
                  File Lain &amp; Sistem: <b style="color: rgba(255,255,255,0.7);">${formatBytes(otherUsedSpace)}</b>
                </span>
              </div>
            </div>
          `;
          storageListEl.insertAdjacentHTML('beforeend', driveItemHtml);
        });
      })
      .catch(err => {
        console.error(err);
        storageListEl.innerHTML = '<div style="color: #ff3838; font-size: 13px;">Gagal memuat data kapasitas disk.</div>';
      });
    }
  } catch (err) {
    console.error('Error fetching settings config:', err);
    listEl.innerHTML = '<div style="color: #ff3838; font-size: 13px;">Gagal memuat konfigurasi.</div>';
    if (storageListEl) {
      storageListEl.innerHTML = '<div style="color: #ff3838; font-size: 13px;">Gagal memuat kapasitas penyimpanan.</div>';
    }
  }
}

async function saveGeneralConfig() {
  const compressionLevel = document.getElementById('settingsCompression')?.value || 'normal';
  const useHardwareAcceleration = document.getElementById('settingsHardwareAccel')?.value === 'true';
  const convertedPath = document.getElementById('settingsConvertedPath')?.value.trim() || '';
  const subsourceApiKey = document.getElementById('settingsSubsourceApiKey')?.value.trim() || '';
  
  try {
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      },
      body: JSON.stringify({ compressionLevel, useHardwareAcceleration, convertedPath, subsourceApiKey })
    });
    
    if (!res.ok) {
      const errText = await res.text();
      alert(`Gagal menyimpan pengaturan: ${errText}`);
      // Reload settings to restore last valid value
      loadSettings();
    }
  } catch (err) {
    console.error('Error saving config:', err);
    alert('Koneksi ke server terputus.');
  }
}

async function addNewMediaPath() {
  const input = document.getElementById('newMediaPathInput');
  const errorEl = document.getElementById('settingsPathError');
  const newPath = input.value.trim();
  
  if (!newPath) return;
  
  errorEl.classList.add('hidden');
  
  try {
    const res = await fetch('/api/config/paths', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      },
      body: JSON.stringify({ path: newPath })
    });
    
    if (res.ok) {
      input.value = '';
      loadSettings();
      fetchMediaLibrary(); // Refresh browsing library cards dynamically!
    } else {
      const errMsg = await res.text();
      errorEl.textContent = errMsg || 'Folder tidak ditemukan atau tidak dapat diakses.';
      errorEl.classList.remove('hidden');
    }
  } catch (err) {
    console.error('Error adding path:', err);
    errorEl.textContent = 'Koneksi ke server gagal.';
    errorEl.classList.remove('hidden');
  }
}

async function removeMediaPath(targetPath) {
  if (!confirm(`Apakah Anda yakin ingin menghapus folder:\n${targetPath}\ndari daftar pustaka media?`)) {
    return;
  }
  
  try {
    const res = await fetch('/api/config/paths', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      },
      body: JSON.stringify({ path: targetPath })
    });
    
    if (res.ok) {
      loadSettings();
      fetchMediaLibrary(); // Refresh dynamic shelf library
    } else {
      const errMsg = await res.text();
      alert(`Gagal menghapus folder: ${errMsg}`);
    }
  } catch (err) {
    console.error('Error removing path:', err);
    alert('Koneksi ke server terputus.');
  }
}

// Request Shutdown to Node.js backend to cleanly turn off the server
async function requestShutdown() {
  const confirmShutdown = confirm("Apakah Anda yakin ingin mematikan server Localflix secara aman?\n\nSemua koneksi aktif ke dashboard dan pemutaran video di perangkat lain akan terputus.");
  if (!confirmShutdown) {
    return;
  }

  // Display the gorgeous fullscreen glassmorphic shutdown overlay screen
  const overlay = document.getElementById('shutdownOverlay');
  if (overlay) {
    overlay.classList.remove('hidden');
  }

  // Close any open modals
  const settingsModal = document.getElementById('settingsModal');
  if (settingsModal) {
    settingsModal.classList.add('hidden');
  }

  try {
    const res = await fetch('/api/server/shutdown', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      }
    });
    
    if (res.ok) {
      console.log('Shutdown request successfully completed by backend.');
    } else {
      console.error('Failed to shutdown server through API.');
    }
  } catch (err) {
    // If the server goes offline before the fetch resolves, it is actually a SUCCESS!
    console.log('Connection closed (Server is offline):', err.message);
  }
}

// Trigger episode compression with confirmation prompt
function triggerEpisodeCompression(id, displayTitle, epTitle) {
  if (confirm(`Apakah Anda yakin ingin mengompres episode:\n"${epTitle}"?\n\nFile hasil kompresi akan menggantikan file asli, sedangkan file asli akan dibackup sebagai "[Backup] ${epTitle}".`)) {
    startConversion(id, displayTitle);
    closeModal();
  }
}

// Trigger episode conversion (no prompt needed as it's required for browser playback)
function triggerEpisodeConversion(id, displayTitle) {
  startConversion(id, displayTitle);
  closeModal();
}

// Request backend to delete backup file for the given media ID
async function deleteBackupFile(id, title) {
  try {
    const res = await fetch(`/api/convert/delete-backup/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });
    if (res.ok) {
      alert(`🗑️ Berkas backup asli untuk "${title}" berhasil dihapus. Ruang penyimpanan hard disk Anda sekarang telah bertambah!`);
      fetchMediaLibrary(); // Refresh browsing layout to reflect any size updates
    } else {
      const errMsg = await res.text();
      alert(`Gagal menghapus berkas backup: ${errMsg}`);
    }
  } catch (err) {
    console.error('Error deleting backup file:', err);
    alert('Koneksi ke server terputus.');
  }
}

// Manually trigger server-side media scanning and metadata crawling
let isScanning = false;
async function triggerLibraryScan() {
  if (isScanning) return;
  isScanning = true;

  // Set loading UI for both shortcuts and settings buttons
  const adminScanBtnText = document.getElementById('adminScanBtnText');
  const settingsScanBtnText = document.getElementById('settingsScanBtnText');
  const scanIcons = document.querySelectorAll('.scan-icon');

  if (adminScanBtnText) adminScanBtnText.textContent = 'Memindai...';
  if (settingsScanBtnText) settingsScanBtnText.textContent = 'Memindai Pustaka...';
  scanIcons.forEach(icon => icon.classList.add('scanning'));

  try {
    const res = await fetch('/api/media/scan', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      }
    });

    if (res.ok) {
      const data = await res.json();
      
      // Update browsing interface with fresh media items
      await fetchMediaLibrary();
      
      alert(`🎉 Pemindaian Berhasil!\n\n- Berkas media terpindai: ${data.scannedFiles}\n- Media baru yang ditambahkan ke database: ${data.newItems}`);
    } else {
      const errMsg = await res.text();
      alert('Gagal memindai pustaka: ' + errMsg);
    }
  } catch (err) {
    console.error('Scanning error:', err);
    alert('Gagal menghubungkan ke server untuk melakukan pemindaian.');
  } finally {
    isScanning = false;
    
    // Restore original UI texts and spin states
    if (adminScanBtnText) adminScanBtnText.textContent = 'Pindai File Baru';
    if (settingsScanBtnText) settingsScanBtnText.textContent = 'Pindai Pustaka Sekarang';
    scanIcons.forEach(icon => icon.classList.remove('scanning'));
  }
}

// ==========================================================================
// CLIENT-SIDE ZIP EXTRACTOR & DYNAMIC SUBTITLE LOADER (DRAG & DROP)
// ==========================================================================

// Client-side SRT to WebVTT converter helper
function srtToVttClient(srtText) {
  let vtt = srtText.trim();
  vtt = vtt.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!vtt.startsWith('WEBVTT')) {
    vtt = 'WEBVTT\n\n' + vtt;
  }
  // Replace timecode commas with dots
  vtt = vtt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return vtt;
}

// Process dragged subtitle file (Supports .srt, .vtt, and .zip archives)
async function processSubtitleFile(file) {
  return new Promise((resolve, reject) => {
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    
    if (ext === '.zip') {
      if (typeof JSZip === 'undefined') {
        alert('Pustaka ekstrak ZIP (JSZip) belum dimuat. Pastikan Anda terhubung ke internet.');
        reject(new Error('JSZip undefined'));
        return;
      }
      
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const zip = await JSZip.loadAsync(e.target.result);
          const subtitleEntries = [];
          
          zip.forEach((relativePath, entry) => {
            const entryExt = relativePath.substring(relativePath.lastIndexOf('.')).toLowerCase();
            if (['.srt', '.vtt'].includes(entryExt)) {
              subtitleEntries.push(entry);
            }
          });
          
          if (subtitleEntries.length === 0) {
            alert('Tidak ditemukan berkas subtitle (.srt atau .vtt) di dalam ZIP ini.');
            reject(new Error('No subtitle in ZIP'));
            return;
          }
          
          // Smart prioritization: check if any file name contains Indonesian markers
          let selectedEntry = subtitleEntries[0];
          const indKeywords = ['ind', 'indonesia', 'in', 'id'];
          
          for (const entry of subtitleEntries) {
            const lowerName = entry.name.toLowerCase();
            const matchesInd = indKeywords.some(kw => lowerName.includes(kw));
            if (matchesInd) {
              selectedEntry = entry;
              console.log(`[JSZip] Smart-selected Indonesian subtitle inside ZIP: ${entry.name}`);
              break;
            }
          }
          
          const srtText = await selectedEntry.async("string");
          resolve({
            filename: selectedEntry.name,
            content: srtText
          });
        } catch (err) {
          console.error('[JSZip] Failed to parse zip archive:', err);
          alert('Gagal mengekstrak berkas ZIP subtitle.');
          reject(err);
        }
      };
      reader.readAsArrayBuffer(file);
    } else if (['.srt', '.vtt'].includes(ext)) {
      const reader = new FileReader();
      reader.onload = (e) => {
        resolve({
          filename: file.name,
          content: e.target.result
        });
      };
      reader.readAsText(file);
    } else {
      alert('Format berkas tidak didukung. Harap masukkan berkas .srt, .vtt, atau .zip.');
      reject(new Error('Unsupported file extension'));
    }
  });
}

// Upload subtitle to the central server storage (Admin only)
async function uploadSubtitleForMedia(mediaId, file) {
  try {
    const processed = await processSubtitleFile(file);
    
    const res = await fetch(`/api/subtitle/upload/${encodeURIComponent(mediaId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      },
      body: JSON.stringify({
        filename: processed.filename,
        content: processed.content
      })
    });
    
    if (res.ok) {
      alert(`🎉 Subtitle "${processed.filename}" berhasil diupload secara terpusat!`);
      // Update local modal data if active movie matches
      if (activeMedia && activeMedia.id === mediaId) {
        activeMedia.hasSubtitle = true;
        const subBadge = document.getElementById('modalSubBadge');
        if (subBadge) subBadge.classList.remove('hidden');
      }
    } else {
      const errText = await res.text();
      alert(`Gagal mengupload subtitle: ${errText}`);
    }
  } catch (err) {
    console.error('Subtitle upload failed:', err);
  }
}

// Tab manager for central subtitle interface
function switchSubtitleTab(tab) {
  const tabUpload = document.getElementById('subTabUpload');
  const tabOnline = document.getElementById('subTabOnline');
  const contentUpload = document.getElementById('modalSubtitleDropzone');
  const contentOnline = document.getElementById('modalSubtitleOnline');

  if (!tabUpload || !tabOnline || !contentUpload || !contentOnline) return;

  if (tab === 'upload') {
    tabUpload.style.color = '#fff';
    tabUpload.style.borderBottomColor = 'var(--primary-color)';
    tabOnline.style.color = 'var(--text-muted)';
    tabOnline.style.borderBottomColor = 'transparent';
    contentUpload.classList.remove('hidden');
    contentOnline.classList.add('hidden');
  } else if (tab === 'online') {
    tabOnline.style.color = '#fff';
    tabOnline.style.borderBottomColor = 'var(--primary-color)';
    tabUpload.style.color = 'var(--text-muted)';
    tabUpload.style.borderBottomColor = 'transparent';
    contentUpload.classList.add('hidden');
    contentOnline.classList.remove('hidden');

    // Automatically fill the search input with media title
    const searchInput = document.getElementById('onlineSubQuery');
    if (searchInput && activeMedia && !searchInput.value.trim()) {
      searchInput.value = activeMedia.title;
    }
  }
}

// Subtitle search on SubSource via backend
async function triggerOnlineSubSearch() {
  const queryInput = document.getElementById('onlineSubQuery');
  const statusEl = document.getElementById('onlineSubStatus');
  const resultsEl = document.getElementById('onlineSubResults');

  if (!queryInput || !statusEl || !resultsEl) return;

  const query = queryInput.value.trim();
  if (!query) {
    statusEl.textContent = 'Silakan masukkan kata kunci pencarian.';
    statusEl.style.display = 'block';
    return;
  }

  statusEl.textContent = 'Mencari subtitle di SubSource...';
  statusEl.style.color = 'var(--text-muted)';
  statusEl.style.display = 'block';
  resultsEl.innerHTML = '';

  try {
    const res = await fetch(`/api/subtitle/search-online?q=${encodeURIComponent(query)}`);
    if (!res.ok) {
      const errText = await res.text();
      let errMessage = errText.trim() || 'Gagal mencari subtitle.';
      try {
        const errJson = JSON.parse(errText);
        if (errJson && errJson.error) {
          errMessage = errJson.error;
        }
      } catch (e) {}
      throw new Error(errMessage);
    }

    let subs = await res.json();
    statusEl.style.display = 'none';

    // Client-side language filtering
    const langFilter = document.getElementById('onlineSubLang')?.value || 'all';
    if (langFilter !== 'all') {
      subs = subs.filter(sub => {
        const subLang = (sub.lang || '').toLowerCase();
        return subLang === langFilter.toLowerCase() || subLang.includes(langFilter.toLowerCase());
      });
    }

    if (subs.length === 0) {
      resultsEl.innerHTML = '<div style="color: var(--text-muted); font-size: 12px; text-align: center; padding: 10px 0;">Tidak ada subtitle ditemukan. Coba kata kunci lain.</div>';
      return;
    }

    subs.forEach(sub => {
      const row = document.createElement('div');
      row.style.cssText = 'display: flex; justify-content: space-between; align-items: center; background: rgba(255, 255, 255, 0.03); border: 1px solid var(--border-color); border-radius: 6px; padding: 8px 12px; transition: var(--transition-smooth);';
      
      row.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; padding-right: 10px;">
          <span style="font-size: 13px; font-weight: 600; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${sub.title}">${sub.title}</span>
          <span style="font-size: 11px; color: var(--text-muted); text-transform: uppercase;">Bahasa: <b>${sub.lang}</b> | Format: <b>${sub.ext}</b></span>
        </div>
        <button class="btn btn-play" onclick="downloadOnlineSubtitle('${sub.id}', '${sub.ext}')" style="background-color: var(--primary-color); color: #fff; border-radius: 4px; font-size: 11px; font-weight: 700; padding: 6px 12px; margin: 0; white-space: nowrap; height: auto;">
          Unduh
        </button>
      `;
      
      resultsEl.appendChild(row);
    });
  } catch (err) {
    console.error(err);
    statusEl.textContent = err.message || 'Terjadi kesalahan koneksi.';
    statusEl.style.color = '#ff3838';
    statusEl.style.display = 'block';
    resultsEl.innerHTML = '<div style="color: #ff3838; font-size: 12px; text-align: center; padding: 10px 0;">Gagal memuat hasil pencarian.</div>';
  }
}

// Download and install subtitle online from backend
async function downloadOnlineSubtitle(subId, ext) {
  if (!activeMedia) return;

  const statusEl = document.getElementById('onlineSubStatus');
  if (statusEl) {
    statusEl.textContent = 'Mengunduh subtitle...';
    statusEl.style.color = 'var(--text-muted)';
    statusEl.style.display = 'block';
  }

  try {
    const res = await fetch('/api/subtitle/download-online', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        subId: subId,
        mediaId: activeMedia.id,
        ext: ext
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      let errMessage = errText.trim() || 'Gagal mengunduh subtitle.';
      try {
        const errJson = JSON.parse(errText);
        if (errJson && errJson.error) {
          errMessage = errJson.error;
        }
      } catch (e) {}
      throw new Error(errMessage);
    }

    if (statusEl) {
      statusEl.textContent = '🎉 Subtitle berhasil diunduh dan dipasang!';
      statusEl.style.color = '#00b894';
      statusEl.style.display = 'block';
    }

    alert('🎉 Subtitle online berhasil diunduh dan dipasang secara terpusat!');
    
    // Update local modal UI sub badge
    activeMedia.hasSubtitle = true;
    const subBadge = document.getElementById('modalSubBadge');
    if (subBadge) subBadge.classList.remove('hidden');

    const subtitleStatusEl = document.getElementById('modalSubtitleStatus');
    const activeSubLangEl = document.getElementById('modalActiveSubLang');
    if (subtitleStatusEl && isAdminActive()) {
      subtitleStatusEl.style.display = 'flex';
      if (activeSubLangEl) {
        activeSubLangEl.textContent = 'Terpasang';
      }
    }

    // Refresh media library behind modal to show SUB indicator badge
    fetchMediaLibrary();
  } catch (err) {
    console.error(err);
    if (statusEl) {
      statusEl.textContent = err.message || 'Gagal mengunduh subtitle.';
      statusEl.style.color = '#ff3838';
      statusEl.style.display = 'block';
    }
    alert(`Gagal mengunduh subtitle: ${err.message}`);
  }
}

// Function for Admin to delete subtitle centrally from details modal
async function deleteSubtitleFile() {
  if (!activeMedia) return;
  
  if (!confirm(`Apakah Anda yakin ingin menghapus subtitle untuk "${activeMedia.title}" dari server?`)) {
    return;
  }
  
  try {
    const res = await fetch(`/api/subtitle/${encodeURIComponent(activeMedia.id)}`, {
      method: 'DELETE',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });
    
    if (res.ok) {
      alert('🗑️ Subtitle berhasil dihapus dari server!');
      
      // Update local modal UI
      activeMedia.hasSubtitle = false;
      
      const subBadge = document.getElementById('modalSubBadge');
      if (subBadge) subBadge.classList.add('hidden');
      
      const subtitleStatusEl = document.getElementById('modalSubtitleStatus');
      if (subtitleStatusEl) subtitleStatusEl.style.display = 'none';
      
      // Refresh browsing layout to reflect subtitle badge removal
      fetchMediaLibrary();
    } else {
      const errMsg = await res.text();
      alert(`Gagal menghapus subtitle: ${errMsg}`);
    }
  } catch (err) {
    console.error('Error deleting subtitle file:', err);
    alert('Koneksi ke server terputus.');
  }
}

// Initialize drag and drop subtitle handlers
function initDragAndDropSubtitles() {
  // 1. Movie Details Modal Dropzone
  const dropzone = document.getElementById('modalSubtitleDropzone');
  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    dropzone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('drag-over');
    });
    dropzone.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('drag-over');
      
      const files = e.dataTransfer.files;
      if (files.length > 0 && activeMedia) {
        const file = files[0];
        await uploadSubtitleForMedia(activeMedia.id, file);
        fetchMediaLibrary(); // Refresh shelves to show SUB badge
      }
    });
  }

  // 2. Video Player Local Drag and Drop Subtitle Player (All Users)
  const player = document.getElementById('videoPlayerOverlay');
  const playerDragOverlay = document.getElementById('playerDragOverlay');
  const video = document.getElementById('mainVideoPlayer');
  
  if (player) {
    player.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    
    player.addEventListener('dragenter', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (playerDragOverlay) playerDragOverlay.classList.remove('hidden');
    });
    
    if (playerDragOverlay) {
      playerDragOverlay.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      
      playerDragOverlay.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        playerDragOverlay.classList.add('hidden');
      });
      
      playerDragOverlay.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        playerDragOverlay.classList.add('hidden');
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
          const file = files[0];
          try {
            const processed = await processSubtitleFile(file);
            let vttText = processed.content;
            
            // Convert to VTT client-side if it's an SRT file
            const fileExt = processed.filename.substring(processed.filename.lastIndexOf('.')).toLowerCase();
            if (fileExt === '.srt') {
              vttText = srtToVttClient(vttText);
            }
            
            // Create a local blob track URL
            const blob = new Blob([vttText], { type: 'text/vtt' });
            const blobUrl = URL.createObjectURL(blob);
            
            // Re-create the subtitle track in the video element
            const existingTrack = document.getElementById('playerSubtitleTrack');
            if (existingTrack) {
              existingTrack.remove();
            }
            
            const newTrack = document.createElement('track');
            newTrack.id = 'playerSubtitleTrack';
            newTrack.kind = 'subtitles';
            newTrack.srclang = 'id';
            newTrack.label = `Lokal: ${processed.filename}`;
            newTrack.src = blobUrl;
            newTrack.default = true;
            
            video.appendChild(newTrack);
            
            setTimeout(() => {
              newTrack.track.mode = 'showing';
            }, 50);

            // Highlight subBtn as active
            const subBtn = document.getElementById('playerSubBtn');
            if (subBtn) {
              subBtn.classList.remove('hidden');
              subBtn.style.opacity = '1';
              subBtn.style.color = 'var(--primary-color)';
            }
            
            alert(`🎉 Subtitle Lokal "${processed.filename}" Berhasil Dimuat Instan!`);
          } catch (err) {
            console.error('Failed to load subtitle into player:', err);
          }
        }
      });
    }
  }
}

// ==========================================================================
// NETFLIX PROFILE MANAGEMENT LOGIC
// ==========================================================================
function getActiveProfileId() {
  return localStorage.getItem('dafflix_active_profile_id') || 'default';
}

function getActiveProfileName() {
  return localStorage.getItem('dafflix_active_profile_name') || 'Utama';
}

function getActiveProfileColor() {
  return localStorage.getItem('dafflix_active_profile_color') || '#e50914';
}

let pendingProfileSelection = null;
let currentEnteredPin = '';

async function loadProfiles() {
  try {
    const res = await fetch('/api/profiles');
    if (!res.ok) throw new Error('Failed to fetch profiles');
    const profiles = await res.json();
    
    const profilesList = document.getElementById('profilesList');
    if (!profilesList) return;
    
    profilesList.innerHTML = '';
    
    const adminActive = isAdminActive();
    
    profiles.forEach(profile => {
      const card = document.createElement('div');
      card.className = 'profile-card';
      card.style.position = 'relative';
      
      const isDefault = profile.id === 'default';
      // Only render delete button if default is false and admin is currently active
      const deleteBtnHtml = (!isDefault && adminActive)
        ? `<div class="profile-delete-btn" onclick="deleteProfile('${profile.id}', event)">×</div>`
        : '';
        
      const editBtnHtml = `<div class="profile-edit-btn" onclick="openEditProfileModal('${profile.id}', '${profile.name.replace(/'/g, "\\'")}', '${profile.avatar_color}', '${profile.pin || ''}', ${profile.kids_mode === 1}, event)" style="position: absolute; bottom: 35px; right: 0px; width: 28px; height: 28px; border-radius: 50%; background: #00b894; color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; border: 2px solid #141414; z-index: 10; font-size: 13px;" title="Edit Profil">✎</div>`;
        
      const initial = profile.name ? profile.name.charAt(0).toUpperCase() : 'U';
      
      card.innerHTML = `
        <div class="profile-avatar" style="background-color: ${profile.avatar_color || '#e50914'};" onclick="selectProfile('${profile.id}', '${profile.name.replace(/'/g, "\\'")}', '${profile.avatar_color}', ${profile.pin ? 'true' : 'false'})">
          ${initial}
        </div>
        <div class="profile-name" onclick="selectProfile('${profile.id}', '${profile.name.replace(/'/g, "\\'")}', '${profile.avatar_color}', ${profile.pin ? 'true' : 'false'})">${profile.name}</div>
        ${deleteBtnHtml}
        ${editBtnHtml}
      `;
      
      profilesList.appendChild(card);
    });
    
    // Only add the "Tambah Profil" card if the admin is active
    if (adminActive) {
      const addCard = document.createElement('div');
      addCard.className = 'profile-card';
      addCard.innerHTML = `
        <div class="profile-avatar profile-add-avatar" onclick="toggleAddProfileModal(true)">+</div>
        <div class="profile-name" onclick="toggleAddProfileModal(true)">Tambah Profil</div>
      `;
      profilesList.appendChild(addCard);
    }
    
  } catch (err) {
    console.error('Error loading profiles:', err);
  }
}

function selectProfile(profileId, profileName, profileColor, hasPin) {
  if (hasPin) {
    pendingProfileSelection = { id: profileId, name: profileName, color: profileColor };
    currentEnteredPin = '';
    updatePinDots();
    document.getElementById('pinErrorMessage').classList.add('hidden');
    document.getElementById('profilePinModal').classList.remove('hidden');
    return;
  }
  selectProfileSuccess(profileId, profileName, profileColor);
}

function selectProfileSuccess(profileId, profileName, profileColor) {
  localStorage.setItem('dafflix_active_profile_id', profileId);
  localStorage.setItem('dafflix_active_profile_name', profileName);
  localStorage.setItem('dafflix_active_profile_color', profileColor);
  
  // Update navbar avatar
  const navbarAvatarIcon = document.getElementById('navbarAvatarIcon');
  if (navbarAvatarIcon) {
    navbarAvatarIcon.style.backgroundColor = profileColor;
    navbarAvatarIcon.textContent = profileName ? profileName.charAt(0).toUpperCase() : 'U';
  }
  
  // Close overlay
  closeProfileSelector();
  
  // Reset homepage cache and reload content
  cachedRandomRecommendations = null;
  fetchMediaLibrary();
}

function cancelProfilePinVerify() {
  document.getElementById('profilePinModal').classList.add('hidden');
  pendingProfileSelection = null;
  currentEnteredPin = '';
}

function updatePinDots() {
  const dots = document.querySelectorAll('.pin-dot');
  dots.forEach((dot, idx) => {
    if (idx < currentEnteredPin.length) {
      dot.style.background = 'var(--primary-color)';
      dot.style.borderColor = 'var(--primary-color)';
    } else {
      dot.style.background = 'transparent';
      dot.style.borderColor = '#555';
    }
  });
}

function pressPinNum(num) {
  if (currentEnteredPin.length >= 4) return;
  currentEnteredPin += num;
  updatePinDots();
  
  if (currentEnteredPin.length === 4) {
    setTimeout(verifyProfilePin, 200);
  }
}

function clearPinVerify() {
  currentEnteredPin = '';
  updatePinDots();
}

function backspacePinVerify() {
  if (currentEnteredPin.length === 0) return;
  currentEnteredPin = currentEnteredPin.slice(0, -1);
  updatePinDots();
}

async function verifyProfilePin() {
  if (!pendingProfileSelection) return;
  try {
    const res = await fetch(`/api/profiles/${pendingProfileSelection.id}/verify-pin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ pin: currentEnteredPin })
    });
    
    if (res.ok) {
      const data = await res.json();
      const token = data.token || '';
      localStorage.setItem('dafflix_profile_token_' + pendingProfileSelection.id, token);
      
      document.getElementById('profilePinModal').classList.add('hidden');
      selectProfileSuccess(pendingProfileSelection.id, pendingProfileSelection.name, pendingProfileSelection.color);
      pendingProfileSelection = null;
      currentEnteredPin = '';
    } else {
      document.getElementById('pinErrorMessage').classList.remove('hidden');
      currentEnteredPin = '';
      updatePinDots();
    }
  } catch (err) {
    console.error('PIN verification error:', err);
  }
}

// Edit Profile Functions
function toggleEditProfileModal(show) {
  const modal = document.getElementById('editProfileModal');
  if (modal) {
    if (show) modal.classList.remove('hidden');
    else modal.classList.add('hidden');
  }
}

function openEditProfileModal(profileId, name, color, pin, kidsMode, event) {
  if (event) event.stopPropagation();
  document.getElementById('editProfileIdInput').value = profileId;
  document.getElementById('editProfileNameInput').value = name;
  document.getElementById('editProfileColorInput').value = color;
  document.getElementById('editProfilePinInput').value = pin || '';
  document.getElementById('editProfileKidsInput').checked = kidsMode;
  toggleEditProfileModal(true);
}

async function submitEditProfile() {
  const id = document.getElementById('editProfileIdInput').value;
  const name = document.getElementById('editProfileNameInput').value;
  const color = document.getElementById('editProfileColorInput').value;
  const pin = document.getElementById('editProfilePinInput').value;
  const kidsMode = document.getElementById('editProfileKidsInput').checked;
  
  if (!name || !name.trim()) {
    alert('Nama profil tidak boleh kosong.');
    return;
  }
  
  try {
    const res = await fetch(`/api/profiles/${id}/update-settings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name, avatarColor: color, pin, kidsMode })
    });
    
    if (res.ok) {
      toggleEditProfileModal(false);
      loadProfiles();
      
      // If current active profile was updated, sync UI
      if (getActiveProfileId() === id) {
        localStorage.setItem('dafflix_active_profile_name', name);
        localStorage.setItem('dafflix_active_profile_color', color);
        const navbarAvatarIcon = document.getElementById('navbarAvatarIcon');
        if (navbarAvatarIcon) {
          navbarAvatarIcon.style.backgroundColor = color;
          navbarAvatarIcon.textContent = name.charAt(0).toUpperCase();
        }
        fetchMediaLibrary();
      }
    } else {
      const err = await res.json();
      alert('Gagal mengedit profil: ' + err.error);
    }
  } catch (err) {
    console.error('Error editing profile:', err);
  }
}

function closeProfileSelector() {
  const overlay = document.getElementById('profileSelectorOverlay');
  if (overlay) {
    overlay.classList.add('hidden');
  }
}

function openProfileSelector() {
  const overlay = document.getElementById('profileSelectorOverlay');
  if (overlay) {
    overlay.classList.remove('hidden');
    
    // Hide cancel button if no profile is currently active to force selection on startup
    const closeBtn = document.getElementById('closeProfileSelectorBtn');
    if (closeBtn) {
      if (localStorage.getItem('dafflix_active_profile_id')) {
        closeBtn.classList.remove('hidden');
      } else {
        closeBtn.classList.add('hidden');
      }
    }
    
    loadProfiles();
  }
}

function toggleAddProfileModal(show) {
  const modal = document.getElementById('addProfileModal');
  if (modal) {
    if (show) {
      modal.classList.remove('hidden');
      const input = document.getElementById('newProfileNameInput');
      if (input) setTimeout(() => input.focus(), 100);
    } else {
      modal.classList.add('hidden');
    }
  }
}

async function submitCreateProfile() {
  const nameInput = document.getElementById('newProfileNameInput');
  const colorInput = document.getElementById('newProfileColorInput');
  
  if (!nameInput) return;
  const name = nameInput.value.trim();
  const color = colorInput ? colorInput.value : '#e50914';
  
  if (!name) {
    alert('Nama profil tidak boleh kosong.');
    return;
  }
  
  try {
    const res = await fetch('/api/profiles', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      },
      body: JSON.stringify({ name, color })
    });
    
    if (res.ok) {
      nameInput.value = '';
      toggleAddProfileModal(false);
      loadProfiles();
    } else {
      const data = await res.json();
      alert('Gagal membuat profil: ' + (data.error || 'Terjadi kesalahan'));
    }
  } catch (err) {
    console.error('Error creating profile:', err);
    alert('Gagal terhubung ke server untuk membuat profil.');
  }
}

async function deleteProfile(profileId, event) {
  if (event) event.stopPropagation();
  
  if (profileId === 'default') {
    alert('Profil utama tidak dapat dihapus.');
    return;
  }
  
  if (!confirm('Apakah Anda yakin ingin menghapus profil ini? Semua progres menonton pada profil ini akan dihapus.')) {
    return;
  }
  
  try {
    const res = await fetch(`/api/profiles/${profileId}`, {
      method: 'DELETE',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });
    
    if (res.ok) {
      alert('Profil berhasil dihapus.');
      // If we deleted the active profile, switch back to default
      if (localStorage.getItem('dafflix_active_profile_id') === profileId) {
        localStorage.setItem('dafflix_active_profile_id', 'default');
        localStorage.setItem('dafflix_active_profile_name', 'Utama');
        localStorage.setItem('dafflix_active_profile_color', '#e50914');
        
        // Update UI
        const navbarAvatarIcon = document.getElementById('navbarAvatarIcon');
        if (navbarAvatarIcon) {
          navbarAvatarIcon.style.backgroundColor = '#e50914';
          navbarAvatarIcon.textContent = 'U';
        }
      }
      
      loadProfiles();
    } else {
      const data = await res.json();
      alert('Gagal menghapus profil: ' + (data.error || 'Terjadi kesalahan'));
    }
  } catch (err) {
    console.error('Error deleting profile:', err);
    alert('Gagal menghapus profil.');
  }
}

// Subtitles Folder Opener
async function openSubtitlesFolder() {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const data = await res.json();
      if (data.mediaPaths && data.mediaPaths.length > 0) {
        openSystemFolder(data.mediaPaths[0] + '/subtitles');
      } else {
        alert('Belum ada folder media terdaftar.');
      }
    }
  } catch (e) {
    console.error(e);
  }
}

// Media location folder opener helper
async function openMediaFolderOnServer(mediaId, depth = 1) {
  if (!mediaId) return;
  try {
    const res = await fetch('/api/server/open-folder', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      },
      body: JSON.stringify({ mediaId, depth })
    });
    if (!res.ok) {
      const errText = await res.text();
      alert(`Gagal membuka folder media: ${errText}`);
    }
  } catch (err) {
    console.error('Error opening media folder:', err);
    alert('Gagal menghubungi server.');
  }
}

// Requests Modal Controller
let isRequestsOpen = false;

function toggleRequestsModal() {
  const modal = document.getElementById('requestsModal');
  if (!modal) return;
  isRequestsOpen = !isRequestsOpen;
  modal.classList.toggle('hidden', !isRequestsOpen);
  
  if (isRequestsOpen) {
    document.body.style.overflow = 'hidden';
    loadRequests();
  } else {
    document.body.style.overflow = '';
  }
}

async function loadRequests() {
  const listEl = document.getElementById('requestsList');
  if (!listEl) return;
  listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 13px; padding: 20px;">Memuat daftar permintaan...</div>';
  
  try {
    const res = await fetch('/api/requests');
    if (!res.ok) throw new Error('API request failed');
    const items = await res.json();
    
    if (items.length === 0) {
      listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 13px; padding: 30px; border: 1px dashed rgba(255,255,255,0.05); border-radius: 8px;">Belum ada media yang di-request. Silakan kirim request di atas!</div>';
      return;
    }
    
    listEl.innerHTML = '';
    
    items.forEach(req => {
      const card = document.createElement('div');
      
      // Determine status style
      let statusColor = '#ff9f43'; // Pending (Orange)
      let statusLabel = 'Menunggu';
      if (req.status === 'downloading') {
        statusColor = '#3b82f6'; // Downloading (Blue)
        statusLabel = 'Sedang Diunduh';
      } else if (req.status === 'completed') {
        statusColor = '#00b894'; // Completed (Green)
        statusLabel = 'Selesai';
      }
      
      card.style.background = 'rgba(255, 255, 255, 0.02)';
      card.style.border = '1px solid var(--border-color)';
      card.style.borderLeft = `4px solid ${statusColor}`;
      card.style.borderRadius = '6px';
      card.style.padding = '12px 16px';
      card.style.display = 'flex';
      card.style.justifyContent = 'space-between';
      card.style.alignItems = 'center';
      card.style.gap = '16px';
      card.style.transition = 'var(--transition-smooth)';
      
      // Format notes
      const notesHtml = req.notes 
        ? `<div style="font-size: 12px; color: var(--text-muted); font-style: italic; margin-top: 4px; background: rgba(0,0,0,0.15); padding: 4px 8px; border-radius: 4px;">📝 ${escapeHtml(req.notes)}</div>` 
        : '';
        
      const timeStr = formatRelativeTime(req.timestamp);
      
      // Left content
      const leftContent = `
        <div style="flex: 1; min-width: 0;">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span style="font-weight: 700; color: #fff; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(req.title)}</span>
            <span style="font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 4px; text-transform: uppercase; background: ${req.type === 'movie' ? 'rgba(229, 9, 20, 0.15)' : 'rgba(0, 184, 148, 0.15)'}; color: ${req.type === 'movie' ? 'var(--primary-color)' : '#00b894'}; border: 1px solid ${req.type === 'movie' ? 'rgba(229, 9, 20, 0.25)' : 'rgba(0, 184, 148, 0.25)'};">
              ${req.type === 'movie' ? 'Film' : 'Series'}
            </span>
          </div>
          <div style="font-size: 11px; color: var(--text-muted); margin-top: 3px;">
            Oleh: <span style="color: #fff; font-weight: 600;">${escapeHtml(req.profile_name)}</span> • ${timeStr}
          </div>
          ${notesHtml}
        </div>
      `;
      
      // Right content (Actions or simple Status badge)
      let rightContent = '';
      if (isAdminActive()) {
        rightContent = `
          <div style="display: flex; align-items: center; gap: 10px;">
            <select onchange="updateRequestStatus(${req.id}, this.value)" style="background: rgba(0, 0, 0, 0.4); border: 1px solid var(--border-color); border-radius: 4px; padding: 4px 8px; color: #fff; font-family: var(--font-main); font-size: 11px; cursor: pointer; outline: none;">
              <option value="pending" ${req.status === 'pending' ? 'selected' : ''}>Menunggu</option>
              <option value="downloading" ${req.status === 'downloading' ? 'selected' : ''}>Diunduh</option>
              <option value="completed" ${req.status === 'completed' ? 'selected' : ''}>Selesai</option>
            </select>
            <button onclick="deleteRequest(${req.id})" title="Hapus Request" style="background: rgba(229, 9, 20, 0.1); border: none; border-radius: 4px; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: #ff3838; transition: background 0.2s ease;">
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        `;
      } else {
        rightContent = `
          <span style="font-size: 11px; font-weight: 700; padding: 4px 8px; border-radius: 4px; background: ${statusColor}1A; color: ${statusColor}; border: 1px solid ${statusColor}33; white-space: nowrap;">
            ${statusLabel}
          </span>
        `;
      }
      
      card.innerHTML = leftContent + rightContent;
      listEl.appendChild(card);
    });
  } catch (err) {
    console.error('Error loading requests:', err);
    listEl.innerHTML = '<div style="text-align: center; color: #ff3838; font-size: 13px; padding: 20px;">Gagal memuat daftar permintaan dari server.</div>';
  }
}

async function submitRequest() {
  const titleInput = document.getElementById('requestTitleInput');
  const typeSelect = document.getElementById('requestTypeSelect');
  const notesInput = document.getElementById('requestNotesInput');
  
  if (!titleInput) return;
  const title = titleInput.value.trim();
  const type = typeSelect ? typeSelect.value : 'movie';
  const notes = notesInput ? notesInput.value.trim() : '';
  
  if (!title) {
    alert('Harap isi judul film atau series yang ingin Anda request!');
    titleInput.focus();
    return;
  }
  
  try {
    const res = await fetch('/api/requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Profile-Name': localStorage.getItem('dafflix_active_profile_name') || 'Utama'
      },
      body: JSON.stringify({ title, type, notes })
    });
    
    if (res.ok) {
      titleInput.value = '';
      if (notesInput) notesInput.value = '';
      loadRequests();
    } else {
      const data = await res.json();
      alert('Gagal mengirim request: ' + (data.error || 'Terjadi kesalahan'));
    }
  } catch (err) {
    console.error('Error submitting request:', err);
    alert('Gagal mengirim request.');
  }
}

async function updateRequestStatus(id, status) {
  try {
    const res = await fetch(`/api/requests/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': getAdminToken()
      },
      body: JSON.stringify({ status })
    });
    if (res.ok) {
      loadRequests();
    } else {
      const data = await res.json();
      alert('Gagal mengupdate status: ' + (data.error || 'Terjadi kesalahan'));
    }
  } catch (err) {
    console.error('Error updating status:', err);
    alert('Gagal menghubungi server.');
  }
}

async function deleteRequest(id) {
  if (!confirm('Apakah Anda yakin ingin menghapus permintaan ini?')) return;
  try {
    const res = await fetch(`/api/requests/${id}`, {
      method: 'DELETE',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });
    if (res.ok) {
      loadRequests();
    } else {
      const data = await res.json();
      alert('Gagal menghapus request: ' + (data.error || 'Terjadi kesalahan'));
    }
  } catch (err) {
    console.error('Error deleting request:', err);
    alert('Gagal menghubungi server.');
  }
}

// Helpers
function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function formatRelativeTime(timestamp) {
  const diffMs = Date.now() - timestamp;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  
  if (diffMins < 1) return 'Baru saja';
  if (diffMins < 60) return `${diffMins} menit lalu`;
  if (diffHours < 24) return `${diffHours} jam lalu`;
  return `${diffDays} hari lalu`;
}

// Toggle Duplicates Detector Modal Overlay
let isDuplicatesOpen = false;

function toggleDuplicatesModal(show) {
  const modal = document.getElementById('duplicatesModal');
  if (!modal) return;
  
  if (show === undefined) {
    isDuplicatesOpen = !isDuplicatesOpen;
  } else {
    isDuplicatesOpen = show;
  }
  
  modal.classList.toggle('hidden', !isDuplicatesOpen);
  
  if (isDuplicatesOpen) {
    document.body.style.overflow = 'hidden';
    loadDuplicatesList();
  } else {
    document.body.style.overflow = '';
  }
}

// Fetch and load the duplicate files list from backend
async function loadDuplicatesList() {
  const listEl = document.getElementById('duplicatesList');
  if (!listEl) return;
  
  listEl.innerHTML = `
    <div style="text-align: center; color: var(--text-muted); font-size: 14px; padding: 40px; display: flex; flex-direction: column; align-items: center; gap: 15px;">
      <svg class="animate-spin" xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--primary-color)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="23 4 23 10 17 10"></polyline>
        <polyline points="1 20 1 14 7 14"></polyline>
        <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
      </svg>
      <span>Mendeteksi file duplikat di hard disk...</span>
    </div>
  `;
  
  try {
    const res = await fetch('/api/admin/duplicates', {
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });
    
    if (!res.ok) throw new Error('API request failed');
    const duplicates = await res.json();
    
    if (duplicates.length === 0) {
      listEl.innerHTML = `
        <div style="text-align: center; color: var(--text-muted); font-size: 14px; padding: 50px 30px; border: 1px dashed rgba(255,255,255,0.08); border-radius: 8px; display: flex; flex-direction: column; align-items: center; gap: 12px;">
          <div style="font-size: 40px;">✨</div>
          <div style="font-weight: 700; color: #fff; font-size: 16px;">Semua Bersih!</div>
          <div style="font-size: 13px; max-width: 400px; line-height: 1.5;">Tidak ditemukan file duplikat (file ganda) pada direktori penyimpanan Dafflix Anda saat ini. Semua ruang disk berjalan optimal!</div>
        </div>
      `;
      return;
    }
    
    listEl.innerHTML = '';
    
    duplicates.forEach(group => {
      const groupCard = document.createElement('div');
      groupCard.style.background = 'rgba(255, 255, 255, 0.02)';
      groupCard.style.border = '1px solid var(--border-color)';
      groupCard.style.borderRadius = '8px';
      groupCard.style.padding = '20px';
      groupCard.style.display = 'flex';
      groupCard.style.flexDirection = 'column';
      groupCard.style.gap = '15px';
      groupCard.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.2)';
      
      const badgeText = group.type === 'movie' ? 'Film' : 'TV Episode';
      const badgeBg = group.type === 'movie' ? 'rgba(229, 9, 20, 0.15)' : 'rgba(0, 184, 148, 0.15)';
      const badgeColor = group.type === 'movie' ? 'var(--primary-color)' : '#00b894';
      const badgeBorder = group.type === 'movie' ? 'rgba(229, 9, 20, 0.25)' : 'rgba(0, 184, 148, 0.25)';
      
      // Group Header
      let headerHtml = `
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 12px;">
          <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
            <span style="font-size: 10px; font-weight: 800; padding: 3px 8px; border-radius: 4px; text-transform: uppercase; background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeBorder}; flex-shrink: 0;">
              ${badgeText}
            </span>
            <h3 style="font-size: 16px; font-weight: 700; color: #fff; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
              ${escapeHtml(group.title)} ${group.year ? `(${group.year})` : ''}
            </h3>
          </div>
          <span style="font-size: 12px; color: var(--text-muted); font-weight: 600; background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 20px;">
            Terdeteksi: ${group.files.length} Berkas
          </span>
        </div>
      `;
      
      // Files list
      let filesListHtml = `<div style="display: flex; flex-direction: column; gap: 10px;">`;
      
      group.files.forEach(file => {
        const isMp4 = file.ext.toLowerCase() === '.mp4';
        const isConverted = file.isConverted;
        const subIndicator = file.hasSubtitle ? `<span style="font-size: 9px; font-weight: 800; background: rgba(162, 155, 254, 0.15); color: #a29bfe; border: 1px solid rgba(162, 155, 254, 0.25); padding: 1px 4px; border-radius: 3px; margin-left: 5px;">SUB</span>` : '';
        
        let fileStatusBadge = '';
        if (file.recommendKeep) {
          fileStatusBadge = `
            <span style="font-size: 11px; font-weight: 700; padding: 4px 8px; border-radius: 4px; background: rgba(0, 184, 148, 0.15); color: #00b894; border: 1px solid rgba(0, 184, 148, 0.25); display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
              Simpan (Direkomendasikan)
            </span>
          `;
        } else {
          fileStatusBadge = `
            <button onclick="deleteSpecificDuplicateFile('${file.id}', '${file.fileName.replace(/'/g, "\\\'")}')" class="shortcut-btn" style="background: rgba(229, 9, 20, 0.12); border-color: rgba(229, 9, 20, 0.25); color: #ff3838; margin: 0; padding: 6px 12px; font-size: 11px; display: inline-flex; align-items: center; gap: 6px; font-weight: 700; transition: all 0.2s ease;">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              Hapus Berkas
            </button>
          `;
        }
        
        let pathBadge = '';
        if (isConverted) {
          pathBadge = `<span style="font-size: 9px; font-weight: 800; background: rgba(59, 130, 246, 0.15); color: #3b82f6; border: 1px solid rgba(59, 130, 246, 0.25); padding: 1px 4px; border-radius: 3px; margin-left: 5px;">CONVERTED</span>`;
        }
        
        filesListHtml += `
          <div style="background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.04); border-radius: 6px; padding: 12px 14px; display: flex; justify-content: space-between; align-items: center; gap: 15px; flex-wrap: wrap;">
            <div style="flex: 1; min-width: 0;">
              <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
                <span style="font-weight: 700; color: #fff; font-size: 13px; word-break: break-all;">${escapeHtml(file.fileName)}</span>
                <span style="font-size: 9px; font-weight: 800; background: rgba(255,255,255,0.08); color: var(--text-muted); border: 1px solid rgba(255,255,255,0.12); padding: 1px 4px; border-radius: 3px;">
                  ${file.ext.toUpperCase()}
                </span>
                ${pathBadge}
                ${subIndicator}
              </div>
              <div style="font-size: 11px; color: var(--text-muted); font-family: monospace; word-break: break-all; margin-top: 4px;" title="${escapeHtml(file.absolutePath)}">
                📍 ${escapeHtml(file.relativePath)}
              </div>
              <div style="font-size: 11px; color: var(--text-muted); margin-top: 3px;">
                Ukuran: <b style="color: #fff;">${file.formattedSize}</b>
              </div>
            </div>
            <div style="flex-shrink: 0;">
              ${fileStatusBadge}
            </div>
          </div>
        `;
      });
      
      filesListHtml += `</div>`;
      
      groupCard.innerHTML = headerHtml + filesListHtml;
      listEl.appendChild(groupCard);
    });
    
  } catch (err) {
    console.error('Error fetching duplicates list:', err);
    listEl.innerHTML = `
      <div style="text-align: center; color: #ff3838; font-size: 14px; padding: 30px; border: 1px solid rgba(229, 9, 20, 0.2); border-radius: 8px; background: rgba(229, 9, 20, 0.05);">
        ⚠️ Gagal mendeteksi berkas ganda. Pastikan server sudah berjalan dan Anda terhubung sebagai Admin.
      </div>
    `;
  }
}

// Request backend to physically delete a specific redundant file from disk
async function deleteSpecificDuplicateFile(fileId, fileName) {
  if (!confirm(`⚠️ PERINGATAN TINDAKAN PERMANEN!\n\nApakah Anda yakin ingin menghapus berkas fisik ini secara permanen dari server?\n\nFile: ${fileName}\n\nSetelah terhapus, berkas ini tidak dapat dipulihkan kembali.`)) {
    return;
  }
  
  try {
    const res = await fetch(`/api/admin/delete-file/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });
    
    if (res.ok) {
      alert(`🗑️ Berkas "${fileName}" berhasil dihapus secara fisik dari disk.`);
      loadDuplicatesList(); // Refresh list immediately
      fetchMediaLibrary(); // Refresh library data in the background
    } else {
      const errMsg = await res.text();
      alert(`Gagal menghapus berkas duplikat: ${errMsg}`);
    }
  } catch (err) {
    console.error('Error deleting duplicate file:', err);
    alert('Koneksi ke server terputus.');
  }
}
// Toggle Backup Manager Modal Overlay (Admin Only)
function toggleBackupsModal(show) {
  const modal = document.getElementById('backupsModal');
  if (!modal) return;

  if (show) {
    modal.classList.remove('hidden');
    loadBackupsList();
  } else {
    modal.classList.add('hidden');
  }
}

// Fetch and render the list of all backup files from server
async function loadBackupsList() {
  const listContainer = document.getElementById('backupsList');
  const cleanBtn = document.getElementById('cleanAllBackupsBtn');
  if (!listContainer) return;

  listContainer.innerHTML = `
    <div style="text-align: center; padding: 40px; color: var(--text-muted);">
      <div class="spinner" style="margin: 0 auto 15px auto;"></div>
      <span>Memindai seluruh folder media untuk berkas backup...</span>
    </div>
  `;
  if (cleanBtn) cleanBtn.classList.add('hidden');

  try {
    const res = await fetch('/api/admin/backups', {
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });

    if (!res.ok) {
      throw new Error(await res.text());
    }

    const data = await res.json();
    
    // Update shortcut button text with actual count
    const btnText = document.getElementById('adminBackupsBtnText');
    if (btnText) {
      btnText.textContent = `Backup (${data.count})`;
    }

    if (data.count === 0) {
      listContainer.innerHTML = `
        <div style="text-align: center; padding: 40px; border: 2px dashed rgba(46, 204, 113, 0.2); border-radius: 12px; background: rgba(46, 204, 113, 0.03);">
          <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#2ecc71" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 12px;">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
            <polyline points="22 4 12 14.01 9 11.01"></polyline>
          </svg>
          <h3 style="font-size: 16px; font-weight: 700; color: #fff; margin: 0 0 4px 0;">Penyimpanan Bersih!</h3>
          <p style="color: var(--text-muted); font-size: 13px; margin: 0;">Tidak ditemukan berkas backup cadangan di server. Penyimpanan Anda dalam kondisi optimal.</p>
        </div>
      `;
      if (cleanBtn) cleanBtn.classList.add('hidden');
      return;
    }

    if (cleanBtn) {
      cleanBtn.classList.remove('hidden');
    }

    // Render detailed beautiful lists of backups
    let html = `
      <div style="background: rgba(46, 204, 113, 0.1); border: 1px solid rgba(46, 204, 113, 0.2); border-radius: 8px; padding: 12px 18px; font-size: 13px; color: #fff; display: flex; align-items: center; justify-content: space-between; margin-bottom: 5px;">
        <span style="display: flex; align-items: center; gap: 8px;">
          <span style="width: 8px; height: 8px; border-radius: 50%; background: #2ecc71; display: inline-block;"></span>
          Terdeteksi <strong>${data.count} berkas backup</strong> aktif di hard disk.
        </span>
        <span style="font-weight: 700; color: #2ecc71;">Potensi Hemat: ${data.formattedTotalSize}</span>
      </div>
    `;

    data.files.forEach((file, idx) => {
      const parts = file.absolutePath.split(/[\\/]/);
      const folderName = parts.length >= 3 ? parts[parts.length - 3] + ' / ' + parts[parts.length - 2] : '';

      html += `
        <div style="background: rgba(255, 255, 255, 0.03); border: 1px solid var(--border-color); border-radius: 8px; padding: 12px 18px; display: flex; justify-content: space-between; align-items: center; gap: 15px; transition: transform 0.2s, background 0.2s; cursor: default;">
          <div style="flex: 1; min-width: 0;">
            <div style="font-weight: 600; font-size: 14px; color: #fff; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">
              ${idx + 1}. ${file.fileName}
            </div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;" title="${file.absolutePath}">
              📁 ${folderName} &nbsp;|&nbsp; 📍 ${file.absolutePath}
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 12px; flex-shrink: 0;">
            <span style="font-size: 12px; font-weight: 700; background: rgba(255,255,255,0.08); padding: 4px 8px; border-radius: 4px; color: #fff;">
              ${file.formattedSize}
            </span>
            <button class="btn btn-play" onclick="deleteSingleBackupFileDirectly('${file.absolutePath.replace(/\\/g, '\\\\')}', '${file.fileName.replace(/'/g, "\\'")}')" style="background: rgba(214, 48, 49, 0.15); border: 1px solid rgba(214, 48, 49, 0.3); color: #ff7675; font-size: 11px; padding: 6px 12px; border-radius: 4px; font-weight: 600; cursor: pointer; transition: all 0.2s;">
              Hapus
            </button>
          </div>
        </div>
      `;
    });

    listContainer.innerHTML = html;
  } catch (err) {
    console.error('Error fetching backups:', err);
    listContainer.innerHTML = `
      <div style="text-align: center; padding: 40px; border: 1px solid rgba(214, 48, 49, 0.2); border-radius: 12px; background: rgba(214, 48, 49, 0.03);">
        <h3 style="font-size: 16px; font-weight: 700; color: #ff7675; margin: 0 0 4px 0;">Gagal Mendeteksi</h3>
        <p style="color: var(--text-muted); font-size: 13px; margin: 0;">${err.message || 'Koneksi ke server terputus.'}</p>
      </div>
    `;
  }
}

// Request backend to delete a single specific backup file
async function deleteSingleBackupFileDirectly(absolutePath, fileName) {
  if (!confirm(`Apakah Anda yakin ingin menghapus berkas backup cadangan ini secara permanen?\n\nFile: ${fileName}\n\nTindakan ini tidak dapat dibatalkan.`)) {
    return;
  }

  try {
    const fileId = bufToHex(new TextEncoder().encode(absolutePath));

    const res = await fetch(`/api/admin/delete-file/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });

    if (res.ok) {
      alert(`🗑️ Berkas backup "${fileName}" berhasil dihapus.`);
      loadBackupsList(); // Refresh list
    } else {
      const errMsg = await res.text();
      alert(`Gagal menghapus berkas backup: ${errMsg}`);
    }
  } catch (err) {
    console.error('Error deleting single backup:', err);
    alert('Koneksi ke server terputus.');
  }
}

// Helper to convert Uint8Array to hex string (browser side hex encoder)
function bufToHex(buffer) {
  return Array.prototype.map.call(new Uint8Array(buffer), x => ('00' + x.toString(16)).slice(-2)).join('');
}

// Request backend to clean ALL detected backup files mass-fully
async function cleanAllBackupFilesMassive() {
  if (!confirm(`⚠️ PERINGATAN TINDAKAN PERMANEN MASSAL!\n\nApakah Anda yakin ingin menghapus SELURUH berkas backup yang terdeteksi secara massal?\n\nTindakan ini aman jika seluruh video hasil kompresi Anda saat ini sudah berjalan optimal di web.`)) {
    return;
  }
  
  if (!confirm(`Konfirmasi terakhir: Hapus semua berkas backup dari server sekarang?`)) {
    return;
  }

  const cleanBtn = document.getElementById('cleanAllBackupsBtn');
  if (cleanBtn) {
    cleanBtn.disabled = true;
    cleanBtn.textContent = '🧹 Membersihkan...';
  }

  try {
    const res = await fetch('/api/admin/backups/clean', {
      method: 'DELETE',
      headers: {
        'X-Admin-Token': getAdminToken()
      }
    });

    if (res.ok) {
      const data = await res.json();
      alert(`🎉 BERHASIL!\n\n${data.message}\n\nPenyimpanan disk server Anda telah bertambah luas.`);
      toggleBackupsModal(false); // Close modal
      
      const btnText = document.getElementById('adminBackupsBtnText');
      if (btnText) btnText.textContent = `Deteksi File Backup`;
    } else {
      const errMsg = await res.text();
      alert(`Gagal membersihkan berkas backup: ${errMsg}`);
    }
  } catch (err) {
    console.error('Error cleaning backups:', err);
    alert('Koneksi ke server terputus.');
  } finally {
    if (cleanBtn) {
      cleanBtn.disabled = false;
      cleanBtn.textContent = '🧹 Bersihkan Semua Backup';
    }
  }
}

