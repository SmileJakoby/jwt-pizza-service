const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../database/database.js', () => ({
  DB: {
    isLoggedIn: jest.fn(),
    addDinerOrder: jest.fn(),
    getMenu: jest.fn(),
  },
  Role: { Admin: 'admin', Diner: 'diner' },
}));
jest.mock('../logger.js', () => ({
  httpLogger: (req, res, next) => next(),
  logException: jest.fn(),
  logFactory: jest.fn(),
}));

const app = require('../service.js');
const config = require('../config.js');
const { DB } = require('../database/database.js');
const metrics = require('../metrics.js');
const logger = require('../logger.js');

const user = { id: 1, name: 'Test diner', email: 'diner@example.com', roles: [{ role: 'admin' }] };
const token = jwt.sign(user, config.jwtSecret);
const order = {
  franchiseId: 1,
  storeId: 1,
  items: [{ menuId: 1, description: 'Veggie', price: 0.05 }],
};

let recordCreation;

beforeEach(() => {
  DB.isLoggedIn.mockResolvedValue(true);
  DB.addDinerOrder.mockResolvedValue({ ...order, id: 1 });
  DB.getMenu.mockResolvedValue([]);
  recordCreation = jest.spyOn(metrics, 'recordPizzaCreation').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test('records failures before the order handler without counting pizzas or revenue', async () => {
  const invalidJson = await request(app).post('/api/order').set('Content-Type', 'application/json').send('{');
  const unauthorized = await request(app).post('/api/order').send(order);
  DB.addDinerOrder.mockRejectedValueOnce(new Error('database unavailable'));
  const databaseFailure = await request(app).post('/api/order').set('Authorization', `Bearer ${token}`).send(order);

  expect([invalidJson.status, unauthorized.status, databaseFailure.status]).toEqual([400, 401, 500]);
  expect(invalidJson.body).not.toHaveProperty('stack');
  expect(databaseFailure.body).not.toHaveProperty('stack');
  expect(logger.logException).toHaveBeenCalledWith(expect.objectContaining({ message: 'database unavailable' }), expect.anything());
  expect(recordCreation).toHaveBeenCalledTimes(3);
  for (const [result] of recordCreation.mock.calls) {
    expect(result).toEqual({ success: false, latencyMs: expect.any(Number), pizzaCount: 0, revenue: 0 });
  }
});

test('records chaos failures once', async () => {
  await request(app).put('/api/order/chaos/true').set('Authorization', `Bearer ${token}`);
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const response = await request(app).post('/api/order').set('Authorization', `Bearer ${token}`).send(order);
  await request(app).put('/api/order/chaos/false').set('Authorization', `Bearer ${token}`);

  expect(response.status).toBe(500);
  expect(DB.addDinerOrder).not.toHaveBeenCalled();
  expect(recordCreation).toHaveBeenCalledTimes(1);
  expect(recordCreation).toHaveBeenCalledWith(
    expect.objectContaining({ success: false, pizzaCount: 0, revenue: 0 })
  );
});

test('retains factory failure and successful order accounting', async () => {
  jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce({ ok: false, status: 500, text: async () => '{}' })
    .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '{}' });

  const failed = await request(app).post('/api/order').set('Authorization', `Bearer ${token}`).send(order);
  const successful = await request(app).post('/api/order/').set('Authorization', `Bearer ${token}`).send(order);
  const menu = await request(app).get('/api/order/menu');

  expect([failed.status, successful.status]).toEqual([500, 200]);
  expect(menu.status).toBe(200);
  expect(recordCreation).toHaveBeenCalledTimes(2);
  expect(recordCreation).toHaveBeenNthCalledWith(1,
    expect.objectContaining({ success: false, pizzaCount: 0, revenue: 0 }));
  expect(recordCreation).toHaveBeenNthCalledWith(2,
    expect.objectContaining({ success: true, pizzaCount: 1, revenue: 0.05 }));
});
