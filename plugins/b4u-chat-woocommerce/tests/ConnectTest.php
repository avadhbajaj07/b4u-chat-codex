<?php
/**
 * Unit coverage for phone, encryption, and retry behavior.
 *
 * @package B4UConnect
 */

use PHPUnit\Framework\TestCase;
use function B4U\WooCommerce\decrypt_local;
use function B4U\WooCommerce\encrypt_local;
use function B4U\WooCommerce\international_phone;
use function B4U\WooCommerce\retry_delay;

final class ConnectTest extends TestCase {
	public function test_parses_supported_national_and_international_formats(): void {
		self::assertSame( '+442079460056', international_phone( '020 7946 0056', 'GB' ) );
		self::assertSame( '+390236618300', international_phone( '02 3661 8300', 'IT' ) );
		self::assertSame( '+12025550142', international_phone( '+1 (202) 555-0142' ) );
		self::assertSame( '+442079460056', international_phone( '00442079460056' ) );
	}

	public function test_rejects_unusable_or_ambiguous_phone_numbers(): void {
		self::assertSame( '', international_phone( '+44000' ) );
		self::assertSame( '', international_phone( '020 7946 0056' ) );
		self::assertSame( '', international_phone( '+1 202 555 0142 ext. 12' ) );
	}

	public function test_credentials_are_authenticated_and_bound_to_the_connection(): void {
		$secret = array( 'secret' => str_repeat( 'a', 64 ) );
		$sealed = encrypt_local( $secret, 'connection:test-a' );
		self::assertNotEmpty( $sealed );
		self::assertStringNotContainsString( $secret['secret'], $sealed );
		self::assertSame( $secret, decrypt_local( $sealed, 'connection:test-a' ) );
		self::assertSame( array(), decrypt_local( $sealed, 'connection:test-b' ) );
		$sealed[20] = 'A' === $sealed[20] ? 'B' : 'A';
		self::assertSame( array(), decrypt_local( $sealed, 'connection:test-a' ) );
	}

	public function test_retry_honors_server_interval_and_is_bounded(): void {
		self::assertSame( 60, retry_delay( 1 ) );
		self::assertSame( 120, retry_delay( 2 ) );
		self::assertSame( 240, retry_delay( 2, 240 ) );
		self::assertSame( 21600, retry_delay( 100, 999999 ) );
	}
}
