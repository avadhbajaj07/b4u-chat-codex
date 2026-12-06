<?php
/**
 * Unit tests run without a WordPress server or external network.
 *
 * @package B4UConnect
 */

define( 'ABSPATH', __DIR__ . '/' );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'MINUTE_IN_SECONDS', 60 );
define( 'DAY_IN_SECONDS', 86400 );

function add_filter() {}
function add_action() {}
function wp_salt() {
	return 'isolated-phpunit-encryption-fixture-key';
}
function wp_json_encode( $value ) {
	return json_encode( $value, JSON_THROW_ON_ERROR );
}

require dirname( __DIR__ ) . '/vendor/autoload.php';
require dirname( __DIR__ ) . '/includes/storage.php';
require dirname( __DIR__ ) . '/includes/connection.php';
