// Meal catalogue. Array order is the default order; IDs and swap order are stable because saved data refers to them.
// Figures are per stated serving (`per`). `method` is a run of short sentences, one step each.
// `summary: true` means the method is only an outline and the linked recipe has the quantities.
// A swap with figures: 'original' has no verified nutrition: the original recipe's figures and time are shown and labelled.

const link = (name, url, recipe) => (recipe ? { name, url, recipe } : { name, url });
const n = (kcal, protein, carbs, fat, fibre) => ({ kcal, protein, carbs, fat, fibre });
const tesco = (id) => `https://www.tesco.com/shop/en-GB/products/${id}`;
const bbc = (slug) => link('BBC Good Food recipe', `https://www.bbcgoodfood.com/recipes/${slug}`, true);

const WAFFLES = link('Potato waffles', 'https://www.birdseye.co.uk/range/potatoes/10-the-original-potato-waffles-567g');
const GRILLED = 266166407, BREADED = 264566336;
const ROAST = link('Roast chicken', tesco(279817839));
const TORTILLA = link('Tortilla', tesco(303350352));
const BAP = link('White bap', tesco(308463055));
const KETCHUP = link('Ketchup', tesco(291659933));
const RICE = 251679518;
const MINCE_SAUCE = [
  link('Lean beef mince', tesco(250871426)), link('Tomato purée', tesco(254879475)), link('Beef stock', tesco(289036757)),
];
const CHILLI = bbc('chilli-con-carne-recipe');

const BAKE_WAFFLES = 'Oven-bake two potato waffles following the pack instructions.';
const COOK_BREADED = 'Cook the breaded chicken thoroughly in the oven following the pack instructions.';
const BROWN_MINCE = 'Brown 125g of lean beef mince (5% fat) in a hot non-stick pan, breaking it up with a spoon. Stir in 1 tbsp (15g) of tomato purée for a minute. Add 125ml of prepared beef stock. Simmer until the mince is cooked through and the sauce thickens.';
const pennePlate = (pasta) => `${BROWN_MINCE} Meanwhile, boil 75g of dried ${pasta} according to the packet. Save a splash of cooking water before draining. If needed, loosen the sauce with the pasta water. Plate the penne and spoon the mince sauce over the top.`;

export const MEALS = [
  {
    id: 26, type: 'Lunch', title: 'Chicken dippers & potato waffles',
    desc: '5 Birds Eye crispy chicken dippers and 2 original potato waffles. Figures combine air-fried dippers and oven-baked waffles. Cook from frozen following each pack, allowing extra time for preheating.',
    time: 15, n: n(412, 13.5, 44, 19.6, 2.5), per: '5 dippers and 2 waffles',
    method: 'Preheat the air fryer and the oven, allowing extra time for this. Air-fry five dippers from frozen following the pack instructions. Oven-bake two potato waffles from frozen following the pack instructions.',
    links: [link('Chicken dippers', 'https://www.birdseye.co.uk/range/chicken/22-crispy-chicken-dippers'), WAFFLES],
    original: { label: 'Chicken dippers', qty: '5 dippers' },
    swaps: [
      {
        label: 'Grilled chicken', qty: '100g ready-to-eat', title: 'Grilled chicken & potato waffles',
        desc: '100g of ready-to-eat flamegrilled chicken with two original potato waffles.',
        time: 15, n: n(298, 23.9, 27.4, 9.9, 1.6), per: '100g chicken and 2 waffles',
        method: `${BAKE_WAFFLES} Measure out 100g of ready-to-eat flamegrilled chicken. Serve with the waffles.`,
        links: [link('Grilled chicken', tesco(GRILLED)), WAFFLES],
      },
      {
        label: 'Breaded chicken', qty: '3 goujons (78g cooked)', title: 'Breaded chicken & potato waffles',
        desc: '3 breaded chicken goujons (78g cooked) with two original potato waffles.',
        time: 20, n: n(390, 12.7, 40, 19.2, 2.9), per: '3 goujons and 2 waffles',
        method: `${BAKE_WAFFLES} ${COOK_BREADED}`,
        links: [link('Breaded chicken', tesco(BREADED)), WAFFLES],
      },
      {
        label: 'Roast chicken', qty: '100g sliced', title: 'Roast chicken & potato waffles',
        desc: '100g of sliced roast chicken with two original potato waffles.',
        time: 15, n: n(323, 29.2, 25.1, 11.3, 1.6), per: '100g chicken and 2 waffles',
        method: `${BAKE_WAFFLES} Measure out 100g of sliced roast chicken. Serve with the waffles.`,
        links: [ROAST, WAFFLES],
      },
    ],
  },
  {
    id: 6, type: 'Dinner', title: 'Chilli con carne & rice',
    desc: 'Spiced beef mince, kidney beans and red pepper over rice. Use a quarter of the chilli batch with 125g cooked long grain rice. Serve without toppings.',
    time: 70, n: n(560, 36.7, 58.6, 17.4, 10.5), per: 'a quarter of the chilli and 125g cooked rice',
    summary: true,
    method: 'Make the beef chilli with kidney beans and red pepper from the linked recipe. Heat 125g of cooked long grain rice per person following the pack instructions. Spoon a quarter of the chilli over the rice. Serve without toppings.',
    links: [CHILLI, link('Long grain rice', tesco(RICE))],
    original: { label: 'Long grain rice', qty: '125g cooked' },
    swaps: [
      {
        label: 'Potato waffles instead of rice', qty: '2 oven-baked waffles', title: 'Chilli & potato waffles',
        desc: 'Serve a quarter of the original beef chilli on two oven-baked waffles instead of rice. Figures exclude toppings.',
        time: 70, n: n(571, 35.5, 46.1, 24.7, 10.6), per: 'a quarter of the chilli and 2 waffles',
        summary: true,
        method: 'Make the beef chilli with kidney beans and red pepper from the linked recipe. Oven-bake two potato waffles per person following the pack instructions. Spoon a quarter of the chilli over the waffles. Serve without toppings.',
        links: [CHILLI, WAFFLES],
      },
      {
        label: 'Tortilla instead of rice', qty: 'One plain 61g tortilla', title: 'Beef chilli wrap',
        desc: 'Fill a plain 61g tortilla with one serving of beef chilli. Serve any extra filling alongside.',
        time: 70, n: n(559, 37.8, 52.4, 19.4, 11.7), per: 'one serving of chilli and a 61g tortilla',
        summary: true,
        method: 'Make the beef chilli with kidney beans and red pepper from the linked recipe. Fill a plain 61g tortilla with one serving, a quarter of the chilli. Serve any extra filling alongside.',
        links: [CHILLI, TORTILLA],
      },
    ],
  },
  {
    id: 34, type: 'Lunch', title: 'Roast chicken wrap',
    desc: 'Sliced roast chicken in a soft flour tortilla. Just two ingredients.',
    time: 5, n: n(311, 31.5, 31.4, 6, 2.7), per: 'one wrap',
    method: 'Lay one plain white tortilla (61g) flat. Warm it according to the pack if you like. Arrange 100g of ready-to-eat roast chicken breast across the middle. Fold the ends in, roll tightly and cut in half.',
    links: [ROAST, TORTILLA],
    original: { label: 'Roast chicken, white tortilla', qty: '100g chicken, 61g tortilla' },
    swaps: [
      {
        label: 'Grilled chicken', qty: '100g ready-to-eat', title: 'Grilled chicken wrap',
        desc: '100g of ready-to-eat flamegrilled chicken in one plain flour tortilla.',
        time: 5, n: n(286, 26.2, 33.7, 4.6, 2.7), per: 'one wrap',
        method: 'Lay out a 61g plain white tortilla. Fill with 100g of ready-to-eat flamegrilled chicken. Fold the sides in and roll tightly.',
        links: [link('Grilled chicken', tesco(GRILLED)), TORTILLA],
      },
      {
        label: 'Breaded chicken', qty: '3 goujons (78g cooked)', title: 'Breaded chicken wrap',
        desc: '3 breaded chicken goujons (78g cooked) in one plain flour tortilla.',
        time: 20, n: n(378, 15, 46.3, 13.9, 4), per: 'one wrap',
        method: `${COOK_BREADED} Lay out a 61g plain white tortilla. Fill with 3 breaded chicken goujons (78g cooked). Fold the sides in and roll tightly.`,
        links: [link('Breaded chicken', tesco(BREADED)), TORTILLA],
      },
      {
        label: 'Wholemeal tortilla', qty: 'One 61g tortilla', title: 'Wholemeal roast chicken wrap',
        desc: '100g of sliced roast chicken in a wholemeal wrap.',
        time: 5, n: n(310, 32.7, 28.1, 6.2, 5.1), per: 'one wrap',
        method: 'Place 100g of ready-to-eat roast chicken on a 61g wholemeal tortilla. Fold in the ends and roll up.',
        links: [ROAST, link('Wholemeal tortilla', tesco(303350398))],
      },
    ],
  },
  {
    id: 19, type: 'Dinner', title: 'Plain beef burger',
    desc: 'One beef patty in a soft white bun with ketchup. Figures include 15g of ketchup.',
    time: 20, n: n(452, 28.9, 44.8, 16.6, 3.8), per: 'one burger',
    method: 'Cook one Tesco Finest beef quarter pounder following its pack instructions until cooked through. Split one large white bap (82g). Add the patty and a tablespoon of ketchup, then close the bun.',
    links: [link('Beef patty', tesco(316656092)), BAP, KETCHUP],
    original: { label: 'Beef patty', qty: 'One quarter pounder' },
    swaps: [
      {
        label: 'Grilled chicken instead of beef', qty: '100g ready-to-eat', title: 'Grilled chicken burger',
        desc: '100g of flamegrilled chicken in a plain white bun with ketchup.',
        time: 5, n: n(324, 28.1, 44.3, 3.1, 2.8), per: 'one burger',
        method: 'Split an 82g white bap. Add 100g of ready-to-eat grilled chicken pieces and 15g ketchup.',
        links: [link('Grilled chicken', tesco(GRILLED)), BAP, KETCHUP],
      },
      {
        label: 'Breaded chicken instead of beef', qty: '3 goujons', title: 'Breaded chicken burger',
        desc: '3 breaded chicken goujons in a plain white bun with ketchup.',
        time: 20, n: n(416, 16.9, 56.9, 12.4, 4.1), per: 'one burger',
        method: `${COOK_BREADED} Place three cooked goujons in an 82g white bap and add 15g ketchup.`,
        links: [link('Breaded chicken', tesco(BREADED)), BAP, KETCHUP],
      },
    ],
  },
  {
    id: 18, type: 'Dinner', title: 'Chicken nuggets',
    desc: 'Chicken breast coated in egg and crisp breadcrumbs. Use the oven or air fryer and serve with your favourite dip.',
    time: 35, n: n(337, 30, 36, 8, 2), per: 'one serving of the recipe',
    summary: true,
    method: 'Coat pieces of chicken breast in egg, then in crisp breadcrumbs. Cook in the oven or air fryer until crisp and cooked through. Serve with your favourite dip.',
    links: [bbc('chicken-nuggets')],
    original: { label: 'Homemade nuggets', qty: 'One serving' },
    swaps: [
      {
        label: 'Grilled chicken bites', qty: '100g ready-to-eat', title: 'Grilled chicken bites',
        desc: '100g of ready-to-eat flamegrilled chicken pieces. Figures exclude dips.',
        time: 5, n: n(107, 21.4, 2.4, 1.3, 0), per: '100g chicken',
        method: 'Portion out 100g of ready-to-eat flamegrilled chicken pieces and serve as directed on the pack.',
        links: [link('Grilled chicken bites', tesco(GRILLED))],
      },
      {
        label: 'Breaded chicken strips', qty: '3 goujons (78g cooked)', title: 'Breaded chicken strips',
        desc: '3 breaded chicken goujons (78g cooked). Figures exclude dips.',
        time: 20, n: n(199, 10.2, 15, 10.6, 1.3), per: '3 goujons',
        method: COOK_BREADED,
        links: [link('Breaded chicken strips', tesco(BREADED))],
      },
    ],
  },
  {
    id: 27, type: 'Dinner', title: 'Beef spaghetti Bolognese',
    desc: 'Lean beef mince with finely chopped carrot, red pepper and a herby sauce. Chop the mushrooms and courgette small for a smoother texture. Makes four portions.',
    time: 40, n: n(431, 30, 70, 6.5, 6), per: 'one of four portions',
    summary: true,
    method: 'Finely chop the carrot and red pepper, and chop the mushrooms and courgette small. Cook the lean beef mince and vegetables in the herby sauce, following the linked recipe. Cook the spaghetti according to the packet. Spoon the beef sauce on top and divide into four portions.',
    links: [link('NHS Healthier Families recipe', 'https://www.nhs.uk/healthier-families/recipes/easy-spaghetti-bolognese/', true)],
    original: { label: 'Spaghetti', qty: 'As in the recipe' },
    swaps: [
      {
        label: 'Penne instead of spaghetti', qty: '75g dry per person', title: 'Beef penne Bolognese',
        desc: 'Replace the spaghetti with 75g dry penne per person. Cook according to the packet and spoon the beef sauce on top.',
        figures: 'original',
        method: 'Make the beef sauce from the original recipe. Cook 75g of dry penne per person according to the packet. Spoon the beef sauce on top.',
      },
    ],
  },
  {
    id: 29, type: 'Dinner', title: 'Lamb bhuna',
    desc: 'Lamb with ginger, garlic, chilli and garam masala in a thick tomato sauce. Includes an hour to marinate.',
    time: 190, n: n(455, 31, 12, 31, 4), per: 'one of four portions',
    summary: true,
    method: 'Marinate the lamb for an hour, following the linked recipe. Cook it with the ginger, garlic, chilli and garam masala in the tomato sauce. Simmer gently until the lamb is tender and the sauce is thick.',
    links: [bbc('lamb-bhuna')],
    original: { label: 'Lamb', qty: 'As in the recipe' },
    swaps: [
      {
        label: 'Beef instead of lamb', qty: '600g diced braising beef for four portions', title: 'Beef bhuna',
        desc: 'Use 600g diced braising beef for the four portions. Follow the same marinade and simmer gently until tender, allowing extra time if needed.',
        figures: 'original',
        method: 'Use 600g of diced braising beef in place of the lamb, for four portions. Follow the same marinade as the original recipe. Simmer gently until tender, allowing extra time if needed.',
      },
    ],
  },
  {
    id: 38, type: 'Dinner', title: 'Paprika chicken & rice',
    desc: 'Chicken thighs and brown rice cooked in one pot with smoked paprika and garlic. Try carrots and red peppers for the mixed veg.',
    time: 50, n: n(519, 38, 55, 15, 9), per: 'one serving of the recipe',
    summary: true,
    method: 'Season the chicken thighs with the smoked paprika and garlic, following the linked recipe. Cook them in one pot with the brown rice and mixed veg, such as carrots and red peppers. Check the chicken is cooked through before serving.',
    links: [bbc('one-pot-chicken-rice')],
    original: { label: 'Chicken thighs', qty: 'As in the recipe' },
    swaps: [
      {
        label: 'Grilled chicken instead of thighs', qty: '100g ready-to-eat per portion', title: 'Paprika rice & grilled chicken',
        desc: 'Make the rice with the original spices and veg, leaving out the thighs. Serve each portion with 100g of ready-to-eat grilled chicken.',
        figures: 'original',
        method: 'Make the rice with the original spices and veg, leaving out the thighs. Serve each portion with 100g of ready-to-eat grilled chicken.',
      },
      {
        label: 'Breaded chicken instead of thighs', qty: '3 goujons per person', title: 'Paprika rice & breaded chicken',
        desc: 'Make the paprika rice without the thighs. Cook three breaded goujons per person following the pack and slice over the rice just before serving.',
        figures: 'original',
        method: 'Make the paprika rice from the original recipe without the thighs. Cook three breaded goujons per person following the pack. Slice them over the rice just before serving.',
      },
    ],
  },
  {
    id: 37, type: 'Dinner', title: 'Cajun beef rice',
    desc: 'Brown the beef mince with garlic and Cajun spices, then simmer the rice in beef stock. Use red peppers for a sweeter flavour.',
    time: 55, n: n(488, 24, 58, 17, 3), per: 'one serving of the recipe',
    summary: true,
    method: 'Brown the beef mince with the garlic, Cajun spices and red peppers, following the linked recipe. Add the rice and simmer it in beef stock until tender.',
    links: [bbc('dirty-rice')],
    original: { label: 'Beef mince', qty: 'As in the recipe' },
    swaps: [
      {
        label: 'Lamb mince instead of beef', qty: 'Same weight, lean', title: 'Cajun lamb rice',
        desc: 'Replace the beef with the same weight of lean lamb mince. Brown it, cook it through and drain excess fat before adding the rice.',
        figures: 'original',
        method: 'Replace the beef with the same weight of lean lamb mince. Brown it with the garlic and Cajun spices and cook it through. Drain excess fat before adding the rice. Simmer the rice in beef stock as in the original recipe.',
      },
    ],
  },
  {
    id: 39, type: 'Dinner', veg: true, title: 'Margherita pizza',
    desc: 'A thin layer of garlic and basil tomato sauce topped with mozzarella. Use vegetarian hard cheese and skip the extra sliced tomatoes. Figures per half pizza.',
    time: 35, n: n(431, 19, 59, 15, 3), per: 'half a pizza',
    summary: true,
    method: 'Make the pizza base from the linked recipe. Spread it with a thin layer of garlic and basil tomato sauce. Top with mozzarella and vegetarian hard cheese, skipping the extra sliced tomatoes. Bake as the recipe directs.',
    links: [bbc('pizza-margherita-4-easy-steps')],
    original: { label: 'Mozzarella and pizza sauce', qty: 'As in the recipe' },
    swaps: [
      {
        label: 'Roasted red pepper instead of tomatoes', qty: 'Drained and sliced', title: 'Red pepper pizza',
        desc: 'Keep the thin layer of pizza sauce. Replace the sliced tomato topping with drained, sliced roasted red pepper and keep the mozzarella.',
        figures: 'original',
        method: 'Make the pizza base from the original recipe. Keep the thin layer of pizza sauce. Replace the sliced tomato topping with drained, sliced roasted red pepper. Keep the mozzarella and vegetarian hard cheese, then bake as the recipe directs.',
      },
    ],
  },
  {
    id: 41, type: 'Dinner', title: 'Penne with beef mince',
    desc: 'Penne topped with lean beef mince simmered in beef stock with a little tomato purée.',
    time: 25, n: n(459, 38.5, 57.1, 7.3, 4.8), per: 'one plate, 75g dry penne and 125g mince',
    method: pennePlate('penne'),
    links: [link('Penne', tesco(254878482)), ...MINCE_SAUCE],
    original: { label: 'Penne', qty: '75g dry' },
    swaps: [
      {
        label: 'Wholewheat penne', qty: '75g dry', title: 'Wholewheat penne with beef mince',
        desc: 'Use 75g dry wholewheat penne with the same beef mince topping.',
        time: 25, n: n(438, 38.3, 50.1, 7.6, 7.6), per: 'one plate, 75g dry penne and 125g mince',
        method: pennePlate('wholewheat penne'),
        links: [link('Wholewheat penne', tesco(260526533)), ...MINCE_SAUCE],
      },
      {
        label: 'Rice instead of penne', qty: '125g cooked', title: 'Rice with beef mince',
        desc: 'Spoon the beef mince sauce over 125g cooked long grain rice.',
        time: 25, n: n(371, 32.3, 41, 7.9, 2.6), per: 'one plate, 125g cooked rice and 125g mince',
        method: `${BROWN_MINCE} Heat the rice following the pack instructions and use half the pack (125g). Spoon the mince over the rice.`,
        links: [link('Rice', tesco(RICE)), ...MINCE_SAUCE],
      },
    ],
  },
  {
    id: 15, type: 'Breakfast', veg: true, title: 'Vanilla French toast',
    desc: 'Dip thick bread in milk and egg with vanilla and cinnamon. Pan-fry until golden. Figures per two slices.',
    time: 15, n: n(240, 11, 34, 6, 2), per: 'two slices',
    summary: true,
    method: 'Mix the milk and egg with vanilla and cinnamon, following the linked recipe. Dip thick slices of bread in the mixture. Pan-fry until golden.',
    links: [link('Allrecipes recipe', 'https://www.allrecipes.com/recipe/7016/french-toast-i/', true)],
    original: { label: 'White bread', qty: '2 thick slices' },
    swaps: [
      {
        label: 'Wholemeal instead of white bread', qty: '2 thick slices per serving', title: 'Wholemeal French toast',
        desc: 'Use two thick slices of wholemeal bread per serving with the same vanilla and cinnamon batter.',
        figures: 'original',
        method: 'Make the same vanilla and cinnamon batter as the original recipe. Dip two thick slices of wholemeal bread per serving. Pan-fry until golden.',
      },
    ],
  },
  {
    id: 40, type: 'Breakfast', veg: true, title: 'Classic pancakes',
    desc: 'Thin, golden pancakes made with flour, milk and egg. The batter makes eight. Figures per pancake.',
    time: 30, n: n(117, 3, 12, 7, 0), per: 'one pancake',
    summary: true,
    method: 'Whisk the flour, milk and egg into a batter, following the linked recipe. Fry eight thin pancakes until golden.',
    links: [bbc('classic-pancakes')],
    original: { label: 'Plain flour', qty: '100g for eight pancakes' },
    swaps: [
      {
        label: 'Wholemeal flour blend', qty: '50g plain and 50g wholemeal for eight pancakes', title: 'Wholemeal pancakes',
        desc: 'For eight pancakes, use 50g plain flour and 50g wholemeal flour in place of 100g plain flour. Thin with a splash of water if needed.',
        figures: 'original',
        method: 'For eight pancakes, use 50g plain flour and 50g wholemeal flour in place of 100g plain flour. Make the batter as in the original recipe. Thin with a splash of water if needed. Fry until golden.',
      },
    ],
  },
  {
    id: 23, type: 'Basic', veg: true, title: 'Potato wedges',
    desc: 'Just potato and olive oil. Bake until crisp outside and fluffy inside. Figures for a quarter of the batch.',
    time: 50, n: n(200, 4, 37, 3, 4), per: 'a quarter of the batch',
    summary: true,
    method: 'Cut the potatoes into wedges and coat them in olive oil, following the linked recipe. Bake until crisp outside and fluffy inside.',
    links: [bbc('potato-wedges')],
    original: { label: 'Homemade wedges', qty: 'A quarter of the batch' },
    swaps: [
      {
        label: 'Potato waffles', qty: '2 original waffles', title: 'Potato waffles',
        desc: 'Two original Birds Eye potato waffles per serving.',
        time: 15, n: n(191, 2.5, 25, 8.6, 1.6), per: '2 waffles',
        method: BAKE_WAFFLES,
        links: [WAFFLES],
      },
    ],
  },
  {
    id: 12, type: 'Basic', veg: true, title: 'Fluffy quinoa',
    desc: 'Cook four portions of fluffy quinoa as a simple side for curry or chicken.',
    time: 25, n: n(172, 7, 28, 3, 4), per: 'one of four portions',
    summary: true,
    method: 'Cook the quinoa until fluffy, following the linked recipe. Divide into four portions and serve as a simple side for curry or chicken.',
    links: [bbc('basic-quinoa')],
    original: { label: 'Quinoa', qty: 'One of four portions' },
    swaps: [
      {
        label: 'Long grain rice', qty: '125g cooked, half a pack', title: 'Long grain rice',
        desc: 'Half a pack of plain long grain rice per serving.',
        time: 2, n: n(180, 3.7, 37.5, 1.3, 1.5), per: 'half a pack (125g)',
        method: 'Heat the rice following the pack instructions and use half the pack (125g).',
        links: [link('Long grain rice', tesco(RICE))],
      },
    ],
  },
];
