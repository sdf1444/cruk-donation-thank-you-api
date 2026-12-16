import { DonationService } from '../src/donation-service';
import type {
  DonationRepository,
  ThankYouPublisher,
} from '../src/donation-service';

function makeFixture() {
  const donations = new Map<string, Set<string>>();
  const thankedUsers = new Set<string>();

  const repository: DonationRepository = {
    async recordDonation(userId, donationId) {
      const userDonations = donations.get(userId) ?? new Set<string>();
      donations.set(userId, userDonations);

      if (userDonations.has(donationId)) {
        return { donationCount: userDonations.size, duplicate: true };
      }

      userDonations.add(donationId);
      return { donationCount: userDonations.size, duplicate: false };
    },

    async claimThankYou(userId) {
      if (thankedUsers.has(userId)) return false;
      thankedUsers.add(userId);
      return true;
    },
  };

  const publishThankYou = jest.fn(
    async (_userId: string, _count: number): Promise<void> => {},
  );
  const publisher: ThankYouPublisher = { publishThankYou };

  return {
    service: new DonationService(repository, publisher),
    publishThankYou,
  };
}

describe('DonationService', () => {
  test('records the first donation without sending a thank-you', async () => {
    const { service, publishThankYou } = makeFixture();

    const result = await service.recordDonation('U1', 'D1');

    expect(result).toEqual({
      donationCount: 1,
      duplicate: false,
      thankYouSent: false,
    });
    expect(publishThankYou).not.toHaveBeenCalled();
  });

  test('sends one thank-you when the user reaches two donations', async () => {
    const { service, publishThankYou } = makeFixture();

    await service.recordDonation('U1', 'D1');
    const result = await service.recordDonation('U1', 'D2');

    expect(result.donationCount).toBe(2);
    expect(result.thankYouSent).toBe(true);
    expect(publishThankYou).toHaveBeenCalledTimes(1);
    expect(publishThankYou).toHaveBeenCalledWith('U1', 2);
  });

  test('does not send another thank-you for later donations', async () => {
    const { service, publishThankYou } = makeFixture();

    await service.recordDonation('U1', 'D1');
    await service.recordDonation('U1', 'D2');
    const result = await service.recordDonation('U1', 'D3');

    expect(result.donationCount).toBe(3);
    expect(result.thankYouSent).toBe(false);
    expect(publishThankYou).toHaveBeenCalledTimes(1);
  });

  test('does not count a repeated donation ID twice', async () => {
    const { service, publishThankYou } = makeFixture();

    await service.recordDonation('U1', 'D1');
    const result = await service.recordDonation('U1', 'D1');

    expect(result).toEqual({
      donationCount: 1,
      duplicate: true,
      thankYouSent: false,
    });
    expect(publishThankYou).not.toHaveBeenCalled();
  });

  test('does not send another thank-you when an eligible donation is repeated', async () => {
    const { service, publishThankYou } = makeFixture();

    await service.recordDonation('U1', 'D1');
    await service.recordDonation('U1', 'D2');
    const result = await service.recordDonation('U1', 'D2');

    expect(result).toEqual({
      donationCount: 2,
      duplicate: true,
      thankYouSent: false,
    });
    expect(publishThankYou).toHaveBeenCalledTimes(1);
  });

  test('sends one thank-you for concurrent requests when the repository grants one claim', async () => {
    const { service, publishThankYou } = makeFixture();

    await service.recordDonation('U1', 'D1');
    await Promise.all([
      service.recordDonation('U1', 'D2'),
      service.recordDonation('U1', 'D3'),
    ]);

    expect(publishThankYou).toHaveBeenCalledTimes(1);
  });
});
