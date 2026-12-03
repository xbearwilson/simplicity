module.exports = {
	plugins: {
		// Nesting and @import are already handled by Sass and Vite.
		// 1. Modern CSS features (stage 2 = widely supported)
		'postcss-preset-env': {
			stage: 2,
			features: {
				'nesting-rules': true,
				'custom-media-queries': true,
			},
		},

		// 2. Browser prefixes
		autoprefixer: {
			overrideBrowserslist: ['last 2 versions', '> 1%', 'not dead'],
			grid: false,
		},

		// 3. Combine duplicate selectors for cleaner CSS
		'postcss-combine-duplicated-selectors': {
			removeDuplicatedProperties: true,
		},

		// 4. Sort and optimize media queries (desktop-first: desktopFirst: true, mobile-first: false)
		'postcss-sort-media-queries': {
			sort: 'desktop-first', // Change to 'mobile-first' if needed
		},

		// 5. Production-only minification
		...(process.env.NODE_ENV === 'production'
			? {
					cssnano: {
						preset: [
							'default',
							{
								discardComments: {
									removeAll: true,
								},
								normalizeWhitespace: true,
								colormin: true,
								minifyFontValues: true,
								minifySelectors: true,
							},
						],
					},
			  }
			: {}),
	},
};
