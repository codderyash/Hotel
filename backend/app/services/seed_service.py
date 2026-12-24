"""Idempotent initial database seeder (roles, default accounts, restaurant, menu & 10 tables)."""

from datetime import datetime, timedelta
from decimal import Decimal
import logging

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    Category,
    MenuItem,
    Order,
    OrderItem,
    OrderStatusHistory,
    Restaurant,
    RestaurantTable,
    Role,
    Subscription,
    User,
)
from app.security.auth import hash_password
from app.services.qr_service import generate_qr_token, generate_table_qr_image

logger = logging.getLogger(__name__)


DEMO_CATEGORIES = [
    ("Starters", "starters", "Crispy bites & freshly grilled appetizers", "flame", 1),
    ("Main Course", "main-course", "Hearty curries, signatures & house classics", "utensils", 2),
    ("Biryani & Rice", "biryani-rice", "Fragrant slow-cooked basmati delicacies", "soup", 3),
    ("Breads & Sides", "breads-sides", "Tandoor-baked breads & fresh accompaniments", "wheat", 4),
    ("Beverages", "beverages", "Coolers, lassis, coffees & artisan teas", "cup-soda", 5),
    ("Desserts", "desserts", "Sweet finishes crafted in-house", "cake-slice", 6),
]

DEMO_MENU_ITEMS = [
    ("starters", "Paneer Tikka Classic", "Char-grilled cottage cheese cubes marinated in smoked hung curd and house spices, served with mint chutney.", "280.00", "10.00", "Chef Special", "/uploads/menu/paneer-tikka.svg", True, True, True, "medium", 12, 1),
    ("starters", "Crispy Corn Chilli Pepper", "Golden sweet corn kernels tossed with cracked black pepper, spring onions and bell peppers.", "220.00", "0.00", None, "/uploads/menu/crispy-corn.svg", True, True, False, "mild", 10, 2),
    ("starters", "Tandoori Chicken Wings", "Juicy spice-rubbed wings roasted in our clay oven with tangy lemon-garlic glaze.", "340.00", "0.00", "Bestseller", "/uploads/menu/tandoori-wings.svg", False, True, True, "hot", 15, 3),
    ("starters", "Mushroom Bruschetta", "Toasted sourdough topped with garlic butter wild mushrooms, herbs and aged parmesan.", "250.00", "0.00", None, "/uploads/menu/mushroom-bruschetta.svg", True, True, False, "none", 10, 4),
    ("main-course", "Paneer Butter Masala", "Velvety tomato-cashew gravy simmered with cultured butter, kasuri methi and soft paneer.", "340.00", "0.00", "Bestseller", "/uploads/menu/paneer-butter-masala.svg", True, True, True, "mild", 15, 1),
    ("main-course", "Dal Makhani Heritage", "Slow-simmered whole black lentils cooked overnight with cream, ginger and mild spices.", "290.00", "15.00", "15% Off", "/uploads/menu/dal-makhani.svg", True, True, True, "mild", 14, 2),
    ("main-course", "Butter Chicken Supreme", "Tender tandoori chicken folded into a rich spiced tomato makhani sauce.", "420.00", "0.00", "Bestseller", "/uploads/menu/butter-chicken.svg", False, True, True, "medium", 18, 3),
    ("main-course", "Malabar Prawn Curry", "Coastal coconut curry infused with curry leaves, kokum and fresh tiger prawns.", "520.00", "0.00", "Weekend Special", "/uploads/menu/prawn-curry.svg", False, False, False, "medium", 20, 4),
    ("biryani-rice", "Hyderabadi Veg Dum Biryani", "Aged basmati layered with seasonal vegetables, saffron, caramelized onions and mint.", "310.00", "0.00", None, "/uploads/menu/veg-biryani.svg", True, True, False, "medium", 16, 1),
    ("biryani-rice", "Signature Chicken Dum Biryani", "Aromatic saffron rice slow-sealed with marinated chicken, served with raita and salan.", "390.00", "10.00", "10% Off", "/uploads/menu/chicken-biryani.svg", False, True, True, "medium", 18, 2),
    ("biryani-rice", "Jeera Pulao", "Fluffy basmati rice tempered with toasted cumin seeds and ghee.", "190.00", "0.00", None, "/uploads/menu/jeera-pulao.svg", True, True, False, "none", 10, 3),
    ("breads-sides", "Butter Garlic Naan", "Soft hand-stretched tandoori flatbread brushed with roasted garlic butter and coriander.", "85.00", "0.00", None, "/uploads/menu/garlic-naan.svg", True, True, False, "none", 6, 1),
    ("breads-sides", "Tandoori Roti", "Whole wheat rustic flatbread crisped on the walls of our clay oven.", "45.00", "0.00", None, "/uploads/menu/tandoori-roti.svg", True, True, False, "none", 5, 2),
    ("breads-sides", "Cucumber Mint Raita", "Chilled whisked yogurt folded with grated cucumber, roasted cumin and fresh mint.", "95.00", "0.00", None, "/uploads/menu/raita.svg", True, True, False, "none", 4, 3),
    ("beverages", "Mango Lassi", "Thick creamy yogurt smoothie blended with sweet Alphonso mango pulp.", "140.00", "0.00", "Refreshing", "/uploads/menu/mango-lassi.svg", True, True, True, "none", 5, 1),
    ("beverages", "Fresh Lime Soda", "Sparkling citrus refresher prepared sweet, salted or mixed with mint.", "90.00", "0.00", None, "/uploads/menu/lime-soda.svg", True, True, False, "none", 4, 2),
    ("beverages", "Filter Coffee", "South Indian slow-dripped dark roast coffee frothed with creamy milk.", "95.00", "0.00", None, "/uploads/menu/filter-coffee.svg", True, True, False, "none", 5, 3),
    ("desserts", "Warm Gulab Jamun", "Golden milk-solid dumplings steeped in cardamom-rose syrup, served warm.", "150.00", "0.00", "House Favorite", "/uploads/menu/gulab-jamun.svg", True, True, True, "none", 6, 1),
]

TABLE_LAYOUT = [
    (1, "Main Hall", 4),
    (2, "Main Hall", 4),
    (3, "Main Hall", 4),
    (4, "Main Hall", 4),
]


def seed_initial_data(db: Session) -> None:
    """Safely seed roles, demo restaurant, staff users, menu and 10 table QR codes."""
    settings = get_settings()

    # 1. Roles
    role_defs = [
        ("super_admin", "Super Admin", "Multi-restaurant platform administrator"),
        ("admin", "Restaurant Admin", "Full access to restaurant management"),
        ("kitchen", "Kitchen Staff", "Live kitchen display & order workflow"),
        ("staff", "Waitstaff / Cashier", "Service requests and billing desk"),
    ]
    role_map = {}
    for name, display, desc in role_defs:
        role = db.query(Role).filter(Role.name == name).first()
        if not role:
            role = Role(name=name, display_name=display, description=desc)
            db.add(role)
            db.flush()
        role_map[name] = role

    # 2. Restaurant
    restaurant = (
        db.query(Restaurant).filter(Restaurant.slug == "green-leaf-kitchen").first()
    )
    if not restaurant:
        restaurant = Restaurant(
            name="Shree Prasad Khanaval",
            slug="green-leaf-kitchen",
            tagline="श्री प्रसाद खानावळ",
            address="Shree Prasad Khanaval",
            currency_symbol="₹",
            currency_code="INR",
            tax_name="GST",
            tax_rate=Decimal("5.00"),
            service_charge_rate=Decimal("0.00"),
            invoice_footer="Thank you for dining with us! • Powered by ScanServe",
            delayed_order_minutes=15,
            allow_legacy_table_url=settings.ALLOW_LEGACY_TABLE_URL,
        )
        db.add(restaurant)
        db.flush()

        db.add(
            Subscription(
                restaurant_id=restaurant.id,
                plan_name="offline_pro",
                status="active",
                monthly_price=Decimal("999.00"),
                max_tables=30,
                max_menu_items=500,
                features_json={
                    "qr_ordering": True,
                    "kitchen_display": True,
                    "analytics": True,
                    "billing": True,
                    "offline_mode": True,
                },
            )
        )

    # 3. Default Users
    default_users = [
        (
            settings.DEFAULT_ADMIN_EMAIL,
            settings.DEFAULT_ADMIN_PASSWORD,
            "Restaurant Manager",
            role_map["admin"],
            restaurant.id,
        ),
        (
            settings.DEFAULT_KITCHEN_EMAIL,
            settings.DEFAULT_KITCHEN_PASSWORD,
            "Head Chef",
            role_map["kitchen"],
            restaurant.id,
        ),
        (
            settings.DEFAULT_SUPER_ADMIN_EMAIL,
            settings.DEFAULT_SUPER_ADMIN_PASSWORD,
            "ScanServe Platform Admin",
            role_map["super_admin"],
            None,
        ),
    ]
    for email, password, full_name, role, rest_id in default_users:
        if not db.query(User).filter(User.email == email).first():
            db.add(
                User(
                    restaurant_id=rest_id,
                    role_id=role.id,
                    full_name=full_name,
                    email=email,
                    password_hash=hash_password(password),
                    is_active=True,
                )
            )

    # 4. Tables + QR PNG generation
    existing_tables = (
        db.query(RestaurantTable)
        .filter(RestaurantTable.restaurant_id == restaurant.id)
        .count()
    )
    if existing_tables == 0:
        for tbl_num, section, cap in TABLE_LAYOUT:
            table = RestaurantTable(
                restaurant_id=restaurant.id,
                table_number=tbl_num,
                display_name=f"Table {tbl_num}",
                section=section,
                capacity=cap,
                qr_token=generate_qr_token(tbl_num),
                status="available",
            )
            db.add(table)
            db.flush()
            try:
                rel_path, _ = generate_table_qr_image(
                    table, restaurant_name=restaurant.name
                )
                table.qr_image_path = rel_path
            except Exception as exc:
                logger.warning("QR generation skipped for table %s: %s", tbl_num, exc)

    # 5. Categories
    cat_map = {}
    for name, slug, desc, icon, order_idx in DEMO_CATEGORIES:
        cat = (
            db.query(Category)
            .filter(Category.restaurant_id == restaurant.id, Category.slug == slug)
            .first()
        )
        if not cat:
            cat = Category(
                restaurant_id=restaurant.id,
                name=name,
                slug=slug,
                description=desc,
                icon=icon,
                display_order=order_idx,
            )
            db.add(cat)
            db.flush()
        cat_map[slug] = cat

    # 6. Menu items
    existing_items = (
        db.query(MenuItem).filter(MenuItem.restaurant_id == restaurant.id).count()
    )
    if existing_items == 0:
        for (
            cat_slug,
            name,
            desc,
            price,
            disc,
            offer,
            img,
            is_veg,
            is_avail,
            is_feat,
            spice,
            prep,
            disp,
        ) in DEMO_MENU_ITEMS:
            db.add(
                MenuItem(
                    restaurant_id=restaurant.id,
                    category_id=cat_map[cat_slug].id,
                    name=name,
                    description=desc,
                    price=Decimal(price),
                    discount_percent=Decimal(disc),
                    special_offer_label=offer,
                    image_url=img,
                    is_veg=is_veg,
                    is_available=is_avail,
                    is_featured=is_feat,
                    spice_level=spice,
                    prep_time_minutes=prep,
                    display_order=disp,
                )
            )
        db.flush()

    # 7. Seed a few historical completed orders so charts look meaningful immediately
    if db.query(Order).filter(Order.restaurant_id == restaurant.id).count() == 0:
        tables = (
            db.query(RestaurantTable)
            .filter(RestaurantTable.restaurant_id == restaurant.id)
            .limit(4)
            .all()
        )
        items = (
            db.query(MenuItem)
            .filter(
                MenuItem.restaurant_id == restaurant.id,
                MenuItem.is_available == True,  # noqa: E712
            )
            .all()
        )
        if tables and len(items) >= 4:
            now = datetime.utcnow()
            sample_configs = [
                (0, 2, [0, 4, 11], [1, 1, 2]),
                (1, 1, [2, 6, 13], [1, 1, 2]),
                (2, 0, [5, 9, 14], [1, 1, 2]),
                (3, 3, [0, 8, 16], [1, 2, 2]),
            ]
            for idx, days_ago, item_idxs, qtys in sample_configs:
                placed = now - timedelta(days=days_ago, hours=2 + idx)
                order_items = []
                subtotal = Decimal("0.00")
                discount = Decimal("0.00")
                for i_pos, qty in zip(item_idxs, qtys):
                    mi = items[i_pos % len(items)]
                    unit = Decimal(mi.price)
                    disc_pct = Decimal(mi.discount_percent or 0)
                    eff = (unit * (Decimal("100") - disc_pct) / Decimal("100")).quantize(
                        Decimal("0.01")
                    )
                    line_gross = unit * qty
                    line_net = eff * qty
                    subtotal += line_gross
                    discount += line_gross - line_net
                    order_items.append(
                        OrderItem(
                            menu_item_id=mi.id,
                            item_name_snapshot=mi.name,
                            is_veg_snapshot=mi.is_veg,
                            unit_price_snapshot=unit,
                            discount_percent_snapshot=disc_pct,
                            effective_unit_price=eff,
                            quantity=qty,
                            line_total=line_net,
                        )
                    )
                taxable = subtotal - discount
                tax = (taxable * Decimal("0.05")).quantize(Decimal("0.01"))
                total = taxable + tax
                code = f"SS-{placed.strftime('%Y%m%d')}-90{idx + 1}"
                order = Order(
                    order_code=code,
                    restaurant_id=restaurant.id,
                    table_id=tables[idx % len(tables)].id,
                    source="qr",
                    status="completed",
                    subtotal=subtotal,
                    discount_amount=discount,
                    tax_rate=Decimal("5.00"),
                    tax_amount=tax,
                    total_amount=total,
                    placed_at=placed,
                    accepted_at=placed + timedelta(minutes=2),
                    preparing_at=placed + timedelta(minutes=4),
                    ready_at=placed + timedelta(minutes=16),
                    served_at=placed + timedelta(minutes=19),
                    completed_at=placed + timedelta(minutes=42),
                )
                order.items = order_items
                order.status_history.append(
                    OrderStatusHistory(
                        from_status=None,
                        to_status="completed",
                        changed_by_role="system",
                        note="Seeded historical demo order",
                        created_at=placed,
                    )
                )
                db.add(order)

    db.commit()
    logger.info("ScanServe seed check completed.")
