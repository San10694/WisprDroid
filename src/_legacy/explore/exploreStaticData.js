// Static fixtures for the Explore screen.
// No networking/state mutations: ViewModel reads from these constants.

export const exploreStaticData = {
  header: {
    brandLabel: 'Myntra',
    searchPlaceholder: 'Search for casual shoes',
  },
  chips: [
    { id: 'fashion', label: 'Fashion' },
    { id: 'beauty', label: 'Beauty' },
    { id: 'home', label: 'Home' },
  ],
  promo: {
    timerTitle: 'End of Reason Sale Ends In',
    timer: '10 : 29 : 46',
    ctaLeft: 'EXTRA 300% OFF',
    ctaRight: 'MISSED YOU?',
    footerLeft: 'SALE EXTENDED',
    // Using remote images as stable placeholders.
    banners: [
      {
        id: 'banner1',
        imageUrl: 'https://picsum.photos/id/1050/800/400',
      },
      {
        id: 'banner2',
        imageUrl: 'https://picsum.photos/id/1005/800/400',
      },
    ],
  },
  bottomNav: [
    { id: 'home', label: 'Home', iconName: 'home-outline' },
    { id: 'category', label: 'Category', iconName: 'grid-outline' },
    { id: 'wishlist', label: 'Wishlist', iconName: 'heart-outline' },
    { id: 'bag', label: 'Bag', iconName: 'bag-outline' },
    { id: 'profile', label: 'Profile', iconName: 'person-outline' },
  ],
  products: [
    {
      id: 'p1',
      chipId: 'fashion',
      title: 'Men Solid Trousers',
      mrp: '1599',
      price: '799',
      imageUrl: 'https://picsum.photos/seed/p1/600/600',
    },
    {
      id: 'p2',
      chipId: 'fashion',
      title: 'Women Floral Dress',
      mrp: '2499',
      price: '1299',
      imageUrl: 'https://picsum.photos/seed/p2/600/600',
    },
    {
      id: 'p3',
      chipId: 'fashion',
      title: 'Men Checked Shirt',
      mrp: '1499',
      price: '899',
      imageUrl: 'https://picsum.photos/seed/p3/600/600',
    },
    {
      id: 'p4',
      chipId: 'beauty',
      title: 'Skin Brightening Serum',
      mrp: '1999',
      price: '999',
      imageUrl: 'https://picsum.photos/seed/p4/600/600',
    },
    {
      id: 'p5',
      chipId: 'beauty',
      title: 'Hair Growth Oil',
      mrp: '1299',
      price: '599',
      imageUrl: 'https://picsum.photos/seed/p5/600/600',
    },
    {
      id: 'p6',
      chipId: 'home',
      title: 'Bed Linen Set',
      mrp: '2999',
      price: '1499',
      imageUrl: 'https://picsum.photos/seed/p6/600/600',
    },
    {
      id: 'p7',
      chipId: 'home',
      title: 'Kitchen Organizer',
      mrp: '899',
      price: '499',
      imageUrl: 'https://picsum.photos/seed/p7/600/600',
    },
    {
      id: 'p8',
      chipId: 'beauty',
      title: 'Moisture Face Cream',
      mrp: '1099',
      price: '549',
      imageUrl: 'https://picsum.photos/seed/p8/600/600',
    },
  ],
};

