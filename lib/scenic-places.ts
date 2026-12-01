export type ScenicTag = "nature" | "river" | "lights" | "historic" | "city" | "quiet";

export type ScenicPlace = {
  id: string;
  name: string;
  short: string;
  lat: number;
  lng: number;
  tags: ScenicTag[];
  /** Pin sits on a public road or a lot a car can reach. */
  drivable: boolean;
  blurb: string;
  from: string;
  to: string;
};

export const SCENIC_PLACES: ScenicPlace[] = [
  { id: "arb", name: "Nichols Arboretum", short: "the Arb", lat: 42.2818, lng: -83.7226, tags: ["nature", "quiet", "river"], drivable: true, blurb: "Peony beds and a quiet entrance off Geddes.", from: "#1F4D3A", to: "#C4D7B2" },
  { id: "gallup", name: "Gallup Park", short: "Gallup", lat: 42.2736, lng: -83.6918, tags: ["nature", "river", "quiet"], drivable: true, blurb: "The Huron widens here, water and willows.", from: "#1D4E63", to: "#9FD0DE" },
  { id: "argo", name: "Argo Cascades", short: "Argo", lat: 42.2918, lng: -83.7472, tags: ["river", "nature"], drivable: true, blurb: "The little cascades beside the river.", from: "#1D4E63", to: "#C4D7B2" },
  { id: "huron", name: "Huron River Drive", short: "the river road", lat: 42.3084, lng: -83.7544, tags: ["river", "nature", "quiet"], drivable: true, blurb: "The river road north of town, trees on both sides.", from: "#1F4D3A", to: "#9FD0DE" },
  { id: "matthaei", name: "Matthaei Botanical Gardens", short: "Matthaei", lat: 42.3015, lng: -83.664, tags: ["nature", "quiet"], drivable: true, blurb: "Glass houses and a long garden, out on Dixboro.", from: "#1F4D3A", to: "#E6D3A3" },
  { id: "island", name: "Island Park", short: "Island Park", lat: 42.2861, lng: -83.7356, tags: ["river", "quiet"], drivable: true, blurb: "A small park where the Huron bends, on Island Drive.", from: "#1D4E63", to: "#C9D4C5" },
  { id: "bird-hills", name: "Bird Hills", short: "Bird Hills", lat: 42.3042, lng: -83.7528, tags: ["nature", "quiet"], drivable: true, blurb: "Woods off Newport. The pin is the lot, not the trail.", from: "#1F4D3A", to: "#8FB39A" },
  { id: "south-main", name: "South Main Street", short: "South Main", lat: 42.2784, lng: -83.7486, tags: ["lights", "city"], drivable: true, blurb: "South Main after dark, storefronts and streetlamps.", from: "#5C2A3E", to: "#F0C14B" },
  { id: "kerrytown", name: "Kerrytown", short: "Kerrytown", lat: 42.2853, lng: -83.7468, tags: ["city", "historic"], drivable: true, blurb: "Brick shops and the market on Detroit Street.", from: "#3E3428", to: "#E6D3A3" },
  { id: "burns", name: "Burns Park", short: "Burns Park", lat: 42.2612, lng: -83.7288, tags: ["quiet", "nature"], drivable: true, blurb: "A quiet neighborhood green, south of campus.", from: "#243044", to: "#C4D7B2" },
  { id: "state", name: "State Street", short: "State Street", lat: 42.2748, lng: -83.7412, tags: ["city", "historic"], drivable: true, blurb: "The campus edge along State, not through the Diag.", from: "#3E3428", to: "#F0C14B" },
  { id: "law-quad", name: "South University at the Law Quad", short: "the Law Quad", lat: 42.2736, lng: -83.7406, tags: ["historic", "quiet"], drivable: true, blurb: "Stone and lamps, seen from South University.", from: "#3E3428", to: "#C9D4C5" },
  { id: "geddes", name: "Geddes Avenue", short: "Geddes", lat: 42.2792, lng: -83.7265, tags: ["quiet", "nature", "historic"], drivable: true, blurb: "Geddes under the trees, between campus and the Arb.", from: "#243044", to: "#C4D7B2" },
  { id: "fuller", name: "Fuller Road riverfront", short: "Fuller", lat: 42.2872, lng: -83.7298, tags: ["river", "nature"], drivable: true, blurb: "Fuller along the river, before North Campus.", from: "#1D4E63", to: "#C4D7B2" },
  { id: "bandemer", name: "Bandemer Park", short: "Bandemer", lat: 42.2968, lng: -83.7442, tags: ["river", "nature"], drivable: true, blurb: "The park edge where the river meets Barton Drive.", from: "#1D4E63", to: "#8FB39A" },
  { id: "county-farm", name: "County Farm Park", short: "County Farm", lat: 42.2562, lng: -83.6905, tags: ["nature", "quiet"], drivable: true, blurb: "Open fields out on Platt, big sky.", from: "#1F4D3A", to: "#E6D3A3" },
  { id: "parker", name: "Parker Mill", short: "Parker Mill", lat: 42.2708, lng: -83.6672, tags: ["nature", "river", "quiet"], drivable: true, blurb: "A small mill and creek where Geddes leaves town.", from: "#1F4D3A", to: "#9FD0DE" },
  { id: "west-park", name: "West Park", short: "West Park", lat: 42.2818, lng: -83.7548, tags: ["quiet", "nature"], drivable: true, blurb: "A west-side park along Chapin, easy and green.", from: "#243044", to: "#C4D7B2" },
  { id: "market", name: "Ann Arbor Farmers Market", short: "the market", lat: 42.2857, lng: -83.7465, tags: ["city", "historic"], drivable: true, blurb: "The market sheds on Detroit Street.", from: "#3E3428", to: "#E6D3A3" },
  { id: "zingermans", name: "Zingerman's", short: "Zingerman's", lat: 42.2847, lng: -83.7481, tags: ["city"], drivable: true, blurb: "The deli corner, warm light on Detroit Street.", from: "#5C2A3E", to: "#F0C14B" },
  { id: "theater", name: "Michigan Theater", short: "the Michigan Theater", lat: 42.2796, lng: -83.7417, tags: ["lights", "historic", "city"], drivable: true, blurb: "The marquee on East Liberty.", from: "#5C2A3E", to: "#F0C14B" },
  { id: "water-hill", name: "Water Hill", short: "Water Hill", lat: 42.2908, lng: -83.7595, tags: ["quiet", "city"], drivable: true, blurb: "Houses and hills west of downtown, quiet streets.", from: "#243044", to: "#E6D3A3" },
  { id: "fuller-park", name: "Fuller Park", short: "Fuller Park", lat: 42.2886, lng: -83.7282, tags: ["river", "nature"], drivable: true, blurb: "A riverside pause on Fuller.", from: "#1D4E63", to: "#C9D4C5" },
  { id: "furstenberg", name: "Furstenberg Nature Area", short: "Furstenberg", lat: 42.2769, lng: -83.701, tags: ["nature", "river", "quiet"], drivable: true, blurb: "Marsh and trees where Fuller meets the river.", from: "#1F4D3A", to: "#9FD0DE" },
  { id: "liberty", name: "East Liberty", short: "Liberty", lat: 42.2793, lng: -83.7482, tags: ["lights", "city"], drivable: true, blurb: "Liberty after dark, a slow block downtown.", from: "#5C2A3E", to: "#E6D3A3" },
];

export function scenicById(id: string) {
  return SCENIC_PLACES.find((place) => place.id === id) ?? null;
}
