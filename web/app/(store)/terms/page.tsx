export const metadata = { title: 'Terms and conditions', description: 'Terms and conditions of shopping on Ebenoba GH, including delivery.' };
export const revalidate = 3600;

export default function Terms() {
  return (
    <div className="st-doc">
      <h1>Terms and conditions</h1>
      <p className="muted">Last updated: December 2026</p>

      <h2>1. Delivery times</h2>
      <p>The “48-hour delivery” option is available only when the seller and the delivery address are both in or very near Kumasi. For all other routes the delivery time depends on the distance between the seller, the Ebenoba hub in Kumasi and the delivery address, and the earliest delivery option offered at checkout is the one that can be met. The delivery estimate is shown at checkout before payment. The exact working of the 48 hours is stated in the delivery estimate at checkout. Delays caused by weather, road conditions, incorrect addresses or a recipient who cannot be reached are not covered by the estimate.</p>

      <h2>2. Delivery methods</h2>
      <p><b>Ebenoba Rider</b> is offered only where a rider can safely carry the order. It is not available when the order weighs more than the rider limit, when an item is larger than 55 × 45 × 45 cm once packed, or when the items together are too bulky for one trip. When a method is not available for an order it is shown greyed out at checkout, and another method (a courier) can be chosen. Large items such as refrigerators, ovens and furniture are delivered by courier.</p>
      <p>International orders are shipped by courier and priced by weight, destination and speed. Customs duties and import taxes, where they apply, are the responsibility of the recipient.</p>

      <h2>3. Prices and payment</h2>
      <p>Prices are in Ghana cedis (GH₵). Payment is made by mobile money or card through Paystack. An order is confirmed only after payment succeeds. Delivery fees are shown at checkout and are added to the order total.</p>

      <h2>4. Returns and refunds</h2>
      <p>A return is accepted only when an item broke while it was being transported. The customer must report it in the app at delivery, while the rider is present, or within the short period shown on the order after delivery is confirmed. The report requires a photo, taken live with the app camera, of the delivery rider holding the broken item with the rider's face clearly visible. Photos from the gallery and reports without the rider in the photo are not accepted. Other reasons, such as a change of mind, are not accepted for returns. The seller and Ebenoba GH review each report, and a rejected report can be appealed once. Approved refunds are made to the original payment method.</p>

      <h2>5. Sellers</h2>
      <p>Products are sold by independent sellers approved by Ebenoba GH. Sellers are responsible for the accuracy of their listings, including weight and packed size.</p>

      <h2>6. Contact</h2>
      <p>Questions about an order can be sent through the Help section of the Ebenoba app, or to the support team using the contact details on the website.</p>

      <p className="muted" style={{ marginTop: 28 }}>These terms are a working draft and should be reviewed by a qualified legal adviser before the shop is promoted publicly.</p>
    </div>
  );
}
