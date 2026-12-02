# Source layout

- `app/` contains Expo Router routes and layouts. Keep route files thin; they
  should render screens from `screens/`.
- `screens/` groups screen UI by feature, such as `search/`, `details/`, and
  `community/`. Keep screen-specific components and view state beside their
  feature.
- `api/` contains remote data access, request helpers, and API types. Use
  provider- or domain-specific names for service modules.
- `components/` contains reusable UI shared by multiple screens. `shell/` is
  app chrome; `ui/` is reusable controls and presentation.
- `theme/` and `store/` contain app-wide appearance and settings state.

When deciding where code belongs, keep route wiring in `app/`, feature UI in
`screens/`, and network requests in `api/`.
