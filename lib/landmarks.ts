export type Landmark = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  side: "left" | "right";
  tip: string;
  line: string;
};

export const landmarks: Landmark[] = [
  {
    id: "zingermans",
    name: "Zingerman's Deli",
    lat: 42.284698,
    lng: -83.745151,
    side: "right",
    tip: "The line is part of the sandwich. Regulars order a #2 or the Georgian Reuben and eat it on the curb.",
    line: "On your right is Zingerman's, the deli every Michigan student eventually claims as their own.",
  },
  {
    id: "kerrytown",
    name: "Kerrytown",
    lat: 42.284209,
    lng: -83.745881,
    side: "left",
    tip: "Saturday is the farmers' market. The rest of the week the shops stay, and so does the smell of the bakery.",
    line: "Kerrytown is the neighborhood around the deli — the Ann Arbor people mean when they say Ann Arbor.",
  },
  {
    id: "main-street",
    name: "Main Street",
    lat: 42.279832,
    lng: -83.748589,
    side: "left",
    tip: "In December the lights run from Huron down through William. The fast way is four blocks. This is not that.",
    line: "South Main. If the lights are up, this is the whole reason for the long way.",
  },
  {
    id: "michigan-theater",
    name: "Michigan Theater",
    lat: 42.279489,
    lng: -83.74175,
    side: "right",
    tip: "A 1928 movie palace. Students come for the midnight shows, and sometimes the organ is the whole point.",
    line: "On your right, the Michigan Theater marquee. Look up before you look at your phone.",
  },
  {
    id: "nickels",
    name: "Nickels Arcade",
    lat: 42.278358,
    lng: -83.741394,
    side: "left",
    tip: "Glass ceiling between State and Maynard. The best shortcut in the rain, and a couple of shops older than the freshmen.",
    line: "Nickels Arcade is the glass hall every student cuts through when the weather turns.",
  },
  {
    id: "burton",
    name: "Burton Memorial Tower",
    lat: 42.279422,
    lng: -83.738714,
    side: "right",
    tip: "If the bells are playing, stop talking. That's the carillon, and it carries farther than people think.",
    line: "Burton Tower. Those are the bells you'll hear from halfway across campus.",
  },
  {
    id: "hill",
    name: "Hill Auditorium",
    lat: 42.279178,
    lng: -83.739079,
    side: "right",
    tip: "The big concert hall. Students get in cheap and still show up late.",
    line: "Hill Auditorium is the concert hall on your right — organs, orchestras, and a lobby that echoes.",
  },
  {
    id: "diag",
    name: "The Diag",
    lat: 42.277103,
    lng: -83.738014,
    side: "left",
    tip: "Everyone walks on the grass. The block M is the photo. In winter it's a wind tunnel with a reputation.",
    line: "On your left is the Diag, the lawn at the middle of campus. The block M is the spot they all stand on.",
  },
  {
    id: "hatcher",
    name: "Hatcher Graduate Library",
    lat: 42.276223,
    lng: -83.738177,
    side: "left",
    tip: "Grad library. Undergrads sneak into the stacks when Shapiro is full and pretend they belong there.",
    line: "Hatcher is the graduate library, the long stone front on the Diag.",
  },
  {
    id: "shapiro",
    name: "Shapiro Library",
    lat: 42.275632,
    lng: -83.737189,
    side: "right",
    tip: "The undergrad library. Everyone calls it the UGLI. It is doing its best.",
    line: "Shapiro is the undergraduate library — the UGLI, if you want to sound like you go here.",
  },
  {
    id: "union",
    name: "Michigan Union",
    lat: 42.27517,
    lng: -83.741513,
    side: "right",
    tip: "The basement bowling alley is real. So is the late-night food. This is where campus feels like a clubhouse.",
    line: "On your right, the Michigan Union. Student life actually happens in here, not on the brochure lawn.",
  },
  {
    id: "law-quad",
    name: "Law Quad",
    lat: 42.27409,
    lng: -83.74029,
    side: "left",
    tip: "The reading room looks like a cathedral. The students are stressed anyway. The quad is the pretty part.",
    line: "The Law Quad. It was built to look older than the university, and it mostly gets away with it.",
  },
  {
    id: "ross",
    name: "Ross School of Business",
    lat: 42.272743,
    lng: -83.737541,
    side: "right",
    tip: "The winter garden is the room they hope you remember. Kresge Library is inside the building, not a separate errand.",
    line: "On your right is the Ross School of Business, on Tappan. The winter garden is the honest hangout.",
  },
  {
    id: "stadium",
    name: "Michigan Stadium",
    lat: 42.265828,
    lng: -83.747827,
    side: "left",
    tip: "The Big House. The number they want is 107,601. On a weekday it's just a very large quiet.",
    line: "Michigan Stadium, the Big House. Don't try to sound casual about the size.",
  },
  {
    id: "duderstadt",
    name: "Duderstadt Center",
    lat: 42.291176,
    lng: -83.715767,
    side: "right",
    tip: "The Dude. North Campus library, labs, and the media studio. Engineering students live over here and complain about the bus.",
    line: "The Duderstadt Center on North Campus — the Dude. This is the engineering orbit.",
  },
  {
    id: "argo",
    name: "Argo Park",
    lat: 42.289949,
    lng: -83.741412,
    side: "left",
    tip: "Cascades and the pond. In summer it's tubes. In December the river is just being a river.",
    line: "On your left, Argo Pond. In warm months the tubes are the whole personality of this bend.",
  },
  {
    id: "huron",
    name: "Huron River",
    lat: 42.308401,
    lng: -83.754371,
    side: "left",
    tip: "Once you leave town the river stays on your left. Barton Dam first, then the woods at Delhi. No freeway.",
    line: "On your left is the Huron. You don't have to talk. The road does this part.",
  },
];

export function landmarkById(id: string) {
  return landmarks.find((landmark) => landmark.id === id) ?? null;
}
